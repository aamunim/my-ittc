<?php

namespace App\Support;

use App\Models\Learn\Batch;
use App\Models\Learn\Student;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;

/** Trainees as MY ITTC knows them: one when they sign in, or all when staff ask. */
class LearnSync
{
    /** The trainee in an answer of the app's /home. */
    public static function fromApp(array $home): ?Student
    {
        $one = collect($home['students'] ?? [])->firstWhere('id', $home['student_id'] ?? null);
        if (! $one) {
            return null;
        }
        $student = self::fill($one, $one['course'] ?? null, $one['batch'] ?? null);
        $student->setFees($home['fees']['installments'] ?? [], $home['fees']['totals']['balance'] ?? null);
        $student->save();

        return $student;
    }

    /** Everyone again by themselves, twice a day at most, while staff work: the page does not wait for it. Only once staff have fetched them the first time. */
    public static function now(StaffAuth $auth, string $token): void
    {
        $last = Learn::raw('fetched_at');
        if (! $last || Carbon::parse($last)->greaterThan(now()->subHours(12)) || ! Cache::add('learn-fetching', 1, now()->addMinutes(30))) {
            return;
        }
        defer(function () use ($auth, $token) {
            function_exists('set_time_limit') && set_time_limit(120);
            rescue(fn () => self::all($auth, $token) && Learn::save('fetched_at', now()->toDateTimeString()));
        });
    }

    /** Everyone, read as the signed-in staff member. Returns how many are active. */
    public static function all(StaffAuth $auth, string $token): int
    {
        $people = $auth->rows($token, 'students', ['select' => 'id,student_code,full_name,status,courses(name),batches(name)', 'order' => 'id']);
        $late = collect($auth->rows($token, 'installment_balances', ['select' => 'installment_id,student_id,due_on,balance,status', 'status' => 'eq.overdue', 'balance' => 'gt.0', 'order' => 'installment_id']))->groupBy('student_id');
        $balances = collect($auth->rows($token, 'student_balances', ['select' => 'student_id,balance', 'balance' => 'gt.0', 'order' => 'student_id']))->pluck('balance', 'student_id');

        return DB::transaction(function () use ($people, $late, $balances) {
            foreach ($people as $one) {
                $student = self::fill($one, $one['courses']['name'] ?? null, $one['batches']['name'] ?? null);
                $student->setFees($late[$one['id']] ?? [], (float) ($balances[$one['id']] ?? 0));
                $student->save();
            }
            // Those no longer in MY ITTC keep their work here, but do not come in.
            if ($people) {
                Student::whereNotIn('ittc_id', array_column($people, 'id'))->update(['is_active' => false]);
            }

            return $people ? Student::where('is_active', true)->count() : 0;
        });
    }

    private static function fill(array $one, ?string $course, ?string $batch): Student
    {
        $student = Student::firstOrNew(['ittc_id' => $one['id']]);
        $student->fill([
            'code' => mb_substr($one['student_code'], 0, 40), 'name' => mb_substr($one['full_name'], 0, 200),
            'batch_id' => Batch::named($course, $batch)?->id,
            // Who left does not come in; who completed the course does.
            'is_active' => ! in_array($one['status'] ?? '', ['archived', 'dropped']), 'is_finished' => ($one['status'] ?? '') === 'completed',
        ]);

        return $student;
    }
}

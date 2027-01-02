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
        // Does MY ITTC cover the fee amounts? Then these pages tell none either.
        $cover = ($home['fees']['hide_fees'] ?? false) === true ? '1' : null;
        if (isset($home['fees']) && Learn::raw('hide_fees') !== $cover) {
            rescue(fn () => Learn::save('hide_fees', $cover));
        }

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
        $people = $auth->trainees($token)['students'] ?? [];

        return DB::transaction(function () use ($people) {
            foreach ($people as $one) {
                $student = self::fill($one, $one['course'], $one['batch']);
                $student->setFees($one['late'], (float) $one['balance']);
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

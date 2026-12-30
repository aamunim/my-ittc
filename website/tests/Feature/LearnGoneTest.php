<?php

namespace Tests\Feature;

use App\Http\Middleware\PageLanguage;
use App\Models\Learn\Batch;
use App\Models\Learn\Binned;
use App\Models\Learn\ClassTime;
use App\Models\Learn\Login;
use App\Models\Learn\Paper;
use App\Models\Learn\Quiz;
use App\Models\Learn\RollCall;
use App\Models\Learn\Student;
use App\Models\Learn\Subject;
use App\Models\Learn\Task;
use App\Support\Bin;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;

/** Trainees and batches MY ITTC no longer has: deleted from the LMS by staff. */
class LearnGoneTest extends LearnTestCase
{
    private const URL = '/staff/lms/trainees/gone';

    protected function setUp(): void
    {
        parent::setUp();
        $this->withUnencryptedCookie(PageLanguage::STAFF, 'en');
        app()->setLocale('en');
    }

    private function ittc(array $ids, array $batches = [], bool $staff = true): void
    {
        Http::fake([
            '*/rpc/is_staff' => Http::response($staff ? 'true' : 'false', 200, ['Content-Type' => 'application/json']),
            '*/rest/v1/students?*' => Http::response(array_map(fn ($id) => ['id' => $id], $ids)),
            '*/rest/v1/batches?*' => Http::response(array_map(fn ($name) => ['id' => $name, 'name' => $name, 'courses' => ['name' => 'B.Ed']], $batches)),
        ]);
    }

    public function test_they_go_with_their_work_and_can_be_brought_back(): void
    {
        [$old, $new] = [Batch::named('B.Ed', 'Demo'), Batch::named('B.Ed', '2027')];
        $gone = $this->trainee(['batch_id' => $old->id, 'ittc_id' => '22222222-2222-4222-8222-222222222222', 'code' => 'DEMO-1', 'name' => 'Demo Trainee']);
        $real = $this->trainee(['batch_id' => $new->id, 'name' => 'Real Trainee']);
        Login::create(['student_id' => $gone->id, 'access_token' => 'a', 'refresh_token' => 'r', 'expires_at' => now(), 'checked_at' => now()]);
        $subject = Subject::create(['name' => 'এক', 'name_en' => 'One', 'is_published' => true]);
        $subject->batches()->attach([$old->id, $new->id]);
        ClassTime::create(['subject_id' => $subject->id, 'batch_id' => $old->id, 'weekday' => 1, 'starts_at' => '09:00', 'ends_at' => '10:00']);
        $task = fn ($batch) => Task::create(['subject_id' => $subject->id, 'batch_id' => $batch, 'title' => 'খাতা', 'due_on' => today(), 'rubric' => [['x', 20]]]);
        [$theirs, $all] = [$task($old->id), $task(null)];
        foreach ([[$theirs, $gone], [$all, $gone], [$all, $real]] as [$t, $s]) {
            $t->papers()->create(['student_id' => $s->id, 'state' => 'sent', 'sent_at' => now(), 'first_at' => now()]);
        }
        $call = fn ($ago, $who) => RollCall::create(['subject_id' => $subject->id, 'day' => today()->subDays($ago), 'starts_at' => '09:30', 'who' => 'x'])->students()->attach(array_fill_keys($who, ['state' => 'p']));
        $call(1, [$gone->id, $real->id]);
        $call(2, [$gone->id]);

        $this->ittc([strtoupper(self::ID)], ['2027']);
        $this->staff()->get(self::URL)->assertOk()->assertSee('Demo Trainee')->assertSee('B.Ed, Demo')->assertDontSee('Real Trainee')->assertDontSee('has no trainee at all');
        $this->staff()->from(self::URL)->delete(self::URL, ['students' => 5, 'batches' => 1])->assertRedirect(self::URL)->assertSessionHas('notice');
        $this->assertSame(2, Student::count());

        $this->staff()->delete(self::URL, ['students' => 1, 'batches' => 1])->assertRedirect('/staff/lms/trainees')->assertSessionHas('ok');
        $this->assertSame([$real->id], Student::pluck('id')->all());
        $this->assertSame([$new->id], Batch::pluck('id')->all());
        $this->assertSame([$all->id], Task::pluck('id')->all());
        $this->assertSame([1, 1, 0, 0], [Paper::count(), RollCall::count(), Login::count(), ClassTime::count()]);
        $this->staff()->get('/staff/lms/trash')->assertOk()->assertSee('Demo Trainee');
        $this->staff()->get(self::URL)->assertOk()->assertSee('nothing to delete');

        // All of it back, the last deleted first.
        foreach (Binned::orderByDesc('id')->get() as $one) {
            $this->assertNull(Bin::restore($one));
        }
        $this->assertSame([2, 2, 2, 3, 2, 1, 1], [Student::count(), Batch::count(), Task::count(), Paper::count(), RollCall::count(), Login::count(), ClassTime::count()]);
        $this->assertSame($old->id, $gone->fresh()->batch_id);
        $this->assertSame(3, DB::table('learn_roll_call_student')->count());
    }

    public function test_nobody_goes_when_my_ittc_does_not_say_who_is_there(): void
    {
        $this->trainee();
        $this->ittc([], staff: false);
        $this->staff()->get(self::URL)->assertRedirect('/staff/lms/trainees')->assertSessionHas('notice');
        $this->staff()->delete(self::URL, ['students' => 1, 'batches' => 0])->assertSessionHas('notice');
        $this->assertSame(1, Student::count());
    }

    public function test_an_error_deletes_nobody(): void
    {
        $this->trainee();
        Http::fake(['*/rpc/is_staff' => Http::response('true', 200, ['Content-Type' => 'application/json']), '*' => Http::response([], 500)]);
        $this->staff()->delete(self::URL, ['students' => 1, 'batches' => 0])->assertSessionHas('notice');
        $this->assertSame(1, Student::count());
    }

    public function test_many_go_in_turns_and_an_emptied_my_ittc_is_told_of(): void
    {
        $batch = Batch::named('B.Ed', 'Demo');
        // Work of a batch nobody handed in goes too; it would be everyone's.
        $quiz = ['subject_id' => Subject::create(['name' => 'এক'])->id, 'batch_id' => $batch->id, 'title' => 'x', 'opens_at' => now(), 'closes_at' => now()->addDay(), 'minutes' => 10];
        Quiz::create($quiz);
        foreach (range(1, 61) as $i) {
            Student::create(['ittc_id' => sprintf('00000000-0000-4000-8000-%012d', $i), 'code' => "D-$i", 'name' => "D $i", 'batch_id' => $batch->id, 'is_active' => true]);
        }
        $this->ittc([]);
        $this->staff()->get(self::URL)->assertOk()->assertSee('has no trainee at all');
        $this->staff()->from(self::URL)->delete(self::URL, ['students' => 61, 'batches' => 1])->assertRedirect(self::URL)->assertSessionHas('ok');
        $this->assertSame([1, 1, 1], [Student::count(), Batch::count(), Quiz::count()]);
        $this->staff()->delete(self::URL, ['students' => 1, 'batches' => 1])->assertRedirect('/staff/lms/trainees');
        $this->assertSame([0, 0, 0], [Student::count(), Batch::count(), Quiz::count()]);
    }
}

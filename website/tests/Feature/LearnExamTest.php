<?php

namespace Tests\Feature;

use App\Models\Learn\Batch;
use App\Models\Learn\RollCall;
use App\Models\Learn\Subject;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\Http;

/** What MY ITTC's panel asks for its exams: a batch's subjects and class attendance. */
class LearnExamTest extends LearnTestCase
{
    private function ask(array $of = [], ?string $token = 'staff-token')
    {
        return ($token ? $this->withToken($token) : $this->withoutToken())->getJson('/learn/panel/batch?'.http_build_query($of + ['course' => 'B.Ed', 'batch' => '2026']));
    }

    private function called(Subject $subject, int $ago, array $marks): void
    {
        RollCall::create(['subject_id' => $subject->id, 'day' => today()->subDays($ago), 'starts_at' => '09:30', 'who' => 'x'])->students()->attach(array_map(fn ($s) => ['state' => $s], $marks));
    }

    public function test_the_panel_gets_the_subjects_and_attendance_of_a_batch(): void
    {
        Http::fake(['*/rpc/is_staff' => Http::response('true', 200, ['Content-Type' => 'application/json'])]);
        $batch = Batch::named('B.Ed', '2026');
        $me = $this->trainee(['batch_id' => $batch->id]);
        $mate = $this->trainee(['batch_id' => $batch->id, 'ittc_id' => '22222222-2222-4222-8222-222222222222', 'code' => 'ITTC-0002']);
        $this->trainee(['batch_id' => $batch->id, 'ittc_id' => '33333333-3333-4333-8333-333333333333', 'code' => 'ITTC-0003']);
        $other = $this->trainee(['ittc_id' => '44444444-4444-4444-8444-444444444444', 'code' => 'ITTC-0004']);
        $subject = Subject::create(['name' => 'মনোবিজ্ঞান', 'name_en' => 'Psychology', 'is_published' => true]);
        $subject->batches()->attach($batch);
        Subject::create(['name' => 'Not theirs', 'is_published' => true]);
        $this->called($subject, 1, [$me->id => 'p', $mate->id => 'a', $other->id => 'p']);
        $this->called($subject, 40, [$me->id => 'a', $mate->id => 'l']);

        $this->ask()->assertOk()->assertExactJson(['known' => true, 'subjects' => [['bn' => 'মনোবিজ্ঞান', 'en' => 'Psychology']], 'attendance' => [$me->ittc_id => 50, $mate->ittc_id => 50]]);
        $this->ask(['from' => today()->subDays(7)->toDateString()])->assertJson(['attendance' => [$me->ittc_id => 100, $mate->ittc_id => 0]]);
        $this->ask(['batch' => 'No such'])->assertOk()->assertJson(['known' => false, 'subjects' => []]);
        $this->ask(['from' => 'yesterday'])->assertUnprocessable();
        Http::assertSent(fn ($r) => $r->hasHeader('Authorization', 'Bearer staff-token'));
    }

    public function test_only_someone_on_the_staff(): void
    {
        $this->ask(token: null)->assertUnauthorized();
        Http::fake(['*/rpc/is_staff' => Http::sequence()->push('false', 200, ['Content-Type' => 'application/json'])->push([], 401)->push([], 500)->whenEmpty(fn () => throw new ConnectionException)]);
        $this->ask()->assertUnauthorized();
        $this->ask()->assertUnauthorized();
        $this->ask()->assertStatus(503);
        $this->ask()->assertStatus(503);
    }
}

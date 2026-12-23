<?php

namespace Tests\Feature;

use App\Http\Middleware\PageLanguage;
use App\Models\Learn\Attempt;
use App\Models\Learn\BankQuestion;
use App\Models\Learn\Batch;
use App\Models\Learn\Chapter;
use App\Models\Learn\Extension;
use App\Models\Learn\File;
use App\Models\Learn\Notice;
use App\Models\Learn\Paper;
use App\Models\Learn\PastAttempt;
use App\Models\Learn\Quiz;
use App\Models\Learn\Student;
use App\Models\Learn\Subject;
use App\Models\Learn\Task;
use App\Support\AtRisk;
use App\Support\Gradebook;
use App\Support\Reminders;
use App\Support\Sheet;
use App\Support\Work;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use ZipArchive;

/** More time, a quiz taken again, the bank to and from Excel, questions that look wrong, and the papers in a ZIP. */
class LearnChanceTest extends LearnTestCase
{
    private const AJAX = ['X-Requested-With' => 'XMLHttpRequest'];

    private Batch $batch;

    private Student $me;

    private Student $mate;

    private Subject $subject;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withUnencryptedCookie(PageLanguage::STAFF, '');
        $this->travelTo('2027-03-20 12:00');
        $this->batch = Batch::create(['course' => 'B.Ed', 'name' => '2026']);
        $this->me = $this->trainee(['batch_id' => $this->batch->id]);
        $this->mate = $this->person(2);
        $this->subject = Subject::create(['name' => 'মনোবিজ্ঞান', 'name_en' => 'Psychology', 'is_published' => true]);
    }

    private function person(int $n): Student
    {
        return $this->trainee(['batch_id' => $this->batch->id, 'ittc_id' => sprintf('%08d-2222-4222-8222-222222222222', $n), 'code' => sprintf('ITTC-%04d', $n), 'name' => "Trainee $n"]);
    }

    private function task(array $of = []): Task
    {
        return Task::create($of + ['subject_id' => $this->subject->id, 'title' => 'কাজ', 'title_en' => 'Essay', 'due_on' => '2027-03-15', 'rubric' => [['Content', 20]], 'counts' => true, 'is_published' => true]);
    }

    private function quiz(array $of = [], int $questions = 2): Quiz
    {
        $quiz = Quiz::create($of + ['subject_id' => $this->subject->id, 'title' => 'কুইজ', 'title_en' => 'Quiz one', 'opens_at' => now()->subDays(3), 'closes_at' => now()->subDay(), 'minutes' => 10, 'tells_now' => false, 'counts' => true, 'is_published' => true]);
        for ($i = 0; $i < $questions; $i++) {
            $quiz->questions()->attach(BankQuestion::create(['subject_id' => $this->subject->id, 'body' => "Question $i", 'options' => ['Right', 'Wrong', 'Other', 'Last']]));
        }

        return $quiz;
    }

    /** Taken, with these options chosen, the right one being the first. */
    private function took(Quiz $quiz, Student $who, array $chose): Attempt
    {
        $sheet = $quiz->questions()->get()->map(fn ($q) => ['id' => $q->id, 'body' => $q->body, 'options' => $q->options, 'right' => 0, 'why' => null])->all();

        return tap(Attempt::create(['quiz_id' => $quiz->id, 'subject_id' => $this->subject->id, 'student_id' => $who->id, 'sheet' => $sheet, 'answers' => $chose, 'out_of' => count($sheet), 'ends_at' => now()->subDay()]))->finish();
    }

    public function test_more_time_for_an_assignment(): void
    {
        $this->setting('late', 'no');
        $task = $this->task();
        $url = "/staff/lms/tasks/$task->id/more";
        $this->as($this->me)->get("/learn/work/$task->id")->assertOk()->assertSee('15 March');
        $this->post("/learn/work/$task->id", ['pages' => [UploadedFile::fake()->createWithContent('a.pdf', '%PDF-1.4 a')]])->assertSessionHas('notice');

        $this->staff()->get("/staff/lms/tasks/$task->id", self::AJAX)->assertOk()->assertSee('Give more time')->assertSee('B.Ed, 2026');
        $this->staff()->post($url, ['for' => 's999', 'until' => '2027-03-25'])->assertSessionHasErrors('for');
        $this->staff()->post($url, ['for' => "s{$this->me->id}", 'until' => '2027-03-15'])->assertSessionHasErrors('until');
        $this->staff()->post($url, ['for' => "s{$this->me->id}", 'until' => '2027-03-21', 'why' => 'Secret illness'])->assertSessionHasNoErrors()->assertSessionHas('ok');
        $this->assertSame('You have more time for Essay: until Sunday, 21 March', Notice::of($this->me)->where('kind', 'more')->sole()->words());
        $this->assertSame(0, Notice::of($this->mate)->count());
        $this->staff()->get("/staff/lms/tasks/$task->id", self::AJAX)->assertSee('Secret illness')->assertSee('until 21 March 2027');

        // Only this trainee has the new day, everywhere.
        $this->assertSame([$task->id], Task::waiting($this->me)->pluck('id')->all());
        $this->assertSame([], Task::waiting($this->mate)->pluck('id')->all());
        Notice::remind($this->me);
        $this->assertSame(1, Notice::of($this->me)->where('kind', 'due')->count());
        $this->assertSame([[$this->me->id], 'More time was given'], [($r = Reminders::all()->firstWhere('key', "task-$task->id"))->ids->all(), str($r->about)->after(', ')->value()]);
        $marks = Gradebook::rows($this->subject, Student::orderBy('id')->get());
        $this->assertSame([null, 0.0], $marks->map(fn ($r) => $r->auto['task'])->all());
        $this->as($this->me)->get("/learn/work/$task->id")->assertSee('21 March')->assertDontSee('Secret illness');
        $this->post("/learn/work/$task->id", ['pages' => [UploadedFile::fake()->createWithContent('a.pdf', '%PDF-1.4 a')]])->assertSessionHas('ok');
        $this->assertSame('2027-03-15', $task->refresh()->due_on->toDateString());
    }

    public function test_a_mark_cut_for_being_late_comes_back_with_more_time(): void
    {
        $this->setting('late', 'cut');
        $task = $this->task();
        foreach ([$this->me, $this->mate] as $who) {
            $paper = $task->papers()->create(['student_id' => $who->id, 'first_at' => '2027-03-17 10:00', 'sent_at' => '2027-03-17 10:00', 'times' => 1, 'state' => 'done']);
            $paper->score([20], 'Sample Teacher');
            $paper->save();
        }
        $late = $paper->score;
        $this->assertLessThan(20.0, $late);
        $this->staff()->post("/staff/lms/tasks/$task->id/more", ['for' => "s{$this->me->id}", 'until' => '2027-03-17'])->assertSessionHas('ok');
        $this->assertSame([20.0, $late], Paper::orderBy('student_id')->pluck('score')->all());
        // Handed in already, and the day is over: nobody is told.
        $this->assertSame(0, Notice::count());
        $this->staff()->post("/staff/lms/tasks/$task->id/more", ['for' => "b{$this->batch->id}", 'until' => '2027-03-17'])->assertSessionHas('ok');
        $this->assertSame([20.0, 20.0], Paper::orderBy('student_id')->pluck('score')->all());
        foreach (Extension::all() as $e) {
            $this->staff()->delete("/staff/lms/more/$e->id")->assertSessionHas('ok');
        }
        $this->assertSame([$late, $late], Paper::orderBy('student_id')->pluck('score')->all());
    }

    public function test_one_with_more_time_has_not_missed_it(): void
    {
        for ($i = 0; $i < 3; $i++) {
            $this->task(['due_on' => '2027-03-1'.$i])->extensions()->create(['student_id' => $this->me->id, 'until' => '2027-03-30', 'who' => 'x']);
        }
        $why = AtRisk::look()->pluck('why', 'id');
        $this->assertSame([[], 1], [$why[$this->me->id], count($why[$this->mate->id])]);
    }

    public function test_more_time_for_a_quiz(): void
    {
        $quiz = $this->quiz();
        $url = "/staff/lms/quizzes/$quiz->id/more";
        $this->took($quiz, $this->mate, [0, 1]);
        $third = $this->person(3);
        $this->staff()->get("/staff/lms/quizzes/$quiz->id", self::AJAX)->assertOk()->assertSee('Give more time');
        $this->staff()->post($url, ['for' => "s{$this->me->id}"])->assertSessionHasErrors('until');
        $this->staff()->post($url, ['for' => "s{$this->me->id}", 'minutes' => 5])->assertSessionHasErrors('until');
        $this->staff()->post($url, ['for' => "s{$this->mate->id}", 'until' => '2027-03-21T12:00'])->assertSessionHasErrors('for');
        $this->as($this->mate)->get("/learn/quizzes/$quiz->id")->assertSee('The right answer');
        $this->staff()->post($url, ['for' => "s{$this->me->id}", 'until' => '2027-03-21T12:00', 'minutes' => 5])->assertSessionHasNoErrors();
        $this->assertSame('You have more time for Quiz one: until 21 March, 12:00 PM', Notice::of($this->me)->sole()->words());

        // The one who is done waits for the right answers now, and the third has missed it.
        $this->as($this->mate)->get("/learn/quizzes/$quiz->id")->assertDontSee('The right answer</small>', false)->assertSee('21 March, 12:00 PM');
        $this->as($third)->get("/learn/quizzes/$quiz->id")->assertSee('It has closed');
        $this->post("/learn/quizzes/$quiz->id/start")->assertSessionHas('notice');
        $this->assertSame([$this->me->id], Reminders::all()->firstWhere('key', "quiz-$quiz->id")->ids->all());
        $this->assertSame([null, 5.0, 0.0], Gradebook::rows($this->subject, Student::orderBy('id')->get())->map(fn ($r) => $r->auto['quiz'])->all());
        $this->as($this->me)->get('/learn/quizzes')->assertSee('15 minutes');
        $this->post("/learn/quizzes/$quiz->id/start");
        $this->assertSame('2027-03-20 12:15', Attempt::where('student_id', $this->me->id)->sole()->ends_at->format('Y-m-d H:i'));
        // What it asks stays while someone has time.
        $this->staff()->delete("/staff/lms/bank/{$this->subject->id}/".BankQuestion::value('id'))->assertSessionHas('notice');
    }

    public function test_a_quiz_is_taken_again(): void
    {
        $quiz = $this->quiz();
        $was = $this->took($quiz, $this->me, [1, 1]);
        $url = "/staff/lms/quizzes/$quiz->id";
        $this->assertSame([0, 0], Work::right([$this->subject->id])->pluck('percent')->all());
        $this->staff()->post("$url/again", ['attempt' => $was->id, 'again_until' => '2027-03-20T11:00'])->assertSessionHasErrors('again_until');
        $this->staff()->post("$url/again", ['attempt' => $was->id, 'again_until' => '2027-03-22T20:00'])->assertSessionHas('ok');
        $this->staff()->get($url, self::AJAX)->assertSee('May take it again until 22 March, 8:00 PM');
        $this->assertSame('You may take the quiz again: Quiz one, until 22 March, 8:00 PM', Notice::of($this->me)->sole()->words());
        $this->as($this->me)->get('/learn/quizzes')->assertSee('Take it again');
        $this->get("/learn/quizzes/$quiz->id")->assertSee('the one you have now: 0 / 2')->assertSee('Start');
        // The same in the app.
        $this->getJson("/learn/quizzes/$quiz->id")->assertJsonPath('open', true);
        // Until it is begun the first one counts.
        $this->assertSame(0.0, Gradebook::rows($this->subject, Student::whereKey($this->me)->get())[0]->auto['quiz']);

        $this->post("/learn/quizzes/$quiz->id/start")->assertRedirect("/learn/quizzes/$quiz->id");
        $this->post("/learn/quizzes/$quiz->id/start");
        $now = Attempt::sole();
        $this->assertSame([$was->id, null, null, null, 1], [$now->id, $now->score, $now->done_at, $now->again_until, PastAttempt::count()]);
        $this->assertSame('2027-03-20 12:10', $now->ends_at->format('Y-m-d H:i'));
        $this->get("/learn/quizzes/$quiz->id")->assertSee('Question 0');
        $this->post("/learn/quizzes/answers/$now->id", ['a' => array_column($now->sheet, 'right')]);
        $this->assertSame(2, $now->refresh()->score);
        $this->get("/learn/quizzes/$quiz->id")->assertSee('Very well done');
        $this->assertSame([100, 100], Work::right([$this->subject->id])->pluck('percent')->all());
        $this->staff()->get($url, self::AJAX)->assertSee('Taken again. Before: 0 / 2');

        // Given once more, and taken back.
        $this->staff()->post("$url/again", ['attempt' => $now->id, 'again_until' => '2027-03-22T20:00']);
        $this->staff()->delete("/staff/lms/again/$now->id")->assertSessionHas('ok');
        $this->as($this->me)->post("/learn/quizzes/$quiz->id/start");
        $this->assertSame([2, 1], [$now->refresh()->score, PastAttempt::count()]);
    }

    public function test_the_same_question_is_not_added_twice(): void
    {
        $url = "/staff/lms/bank/{$this->subject->id}";
        $this->staff()->post($url, ['body' => 'সপ্তাহে কয়টি দিন?', 'options' => ['৭', '5'], 'right' => 0])->assertSessionHasNoErrors();
        $this->staff()->post($url, ['body' => ' সপ্তাহে  কয়টি দিন ', 'options' => ['6', '7'], 'right' => 1])->assertSessionHasErrors('body');
        // The same words with another answer are another question.
        $this->staff()->post($url, ['body' => 'সপ্তাহে কয়টি দিন?', 'options' => ['6', '7'], 'right' => 0])->assertSessionHasNoErrors();
        $this->staff()->post($url, ['many' => "1. সপ্তাহে কয়টি দিন\n*a) 7\nb) 9\n\n2. New one?\n*a) 2.5\nb) 25\n\n3. new one\n*a) 2.5\nb) 3"])->assertSessionHas('ok', '1 question added. 2 were there already and are left out.');
        $this->staff()->post($url, ['many' => "1. New one?\n*a) 2.5\nb) 25"])->assertSessionHasErrors('many');
        $this->assertSame(3, BankQuestion::count());
        // One changed without touching its words is saved.
        $first = BankQuestion::oldest('id')->first();
        $this->staff()->post("$url/$first->id", ['body' => $first->body, 'options' => ['৭', '8'], 'right' => 0])->assertSessionHasNoErrors();

        $twin = BankQuestion::create(['subject_id' => $this->subject->id, 'body' => 'NEW ONE', 'options' => ['2.5', '1']]);
        $this->assertSame([$twin->id - 1, $twin->id], Work::twice([$this->subject->id]));
        $this->staff()->get("/staff/lms/bank?subject={$this->subject->id}&look=twice")->assertOk()->assertSee('NEW ONE')->assertSee('The same twice 2')->assertDontSee('সপ্তাহে');
    }

    public function test_the_bank_goes_to_excel_and_comes_back(): void
    {
        $chapter = Chapter::create(['subject_id' => $this->subject->id, 'title' => 'প্রথম', 'title_en' => 'First', 'position' => 1]);
        BankQuestion::create(['subject_id' => $this->subject->id, 'chapter_id' => $chapter->id, 'body' => "Which are right?\ni. one\nii. two", 'options' => ['i', '30', 'ii'], 'why' => 'So', 'in_practice' => true]);
        $url = "/staff/lms/bank-excel/{$this->subject->id}";
        $path = $this->staff()->get($url)->assertOk()->baseResponse->getFile()->getPathname();
        $sheet = Sheet::file($path, true);
        $this->assertSame(['First', "Which are right?\ni. one\nii. two", 'i', '30', 'ii', '', '', '', 'So', 'Yes'], $sheet[1]);
        $file = fn () => new UploadedFile($path, 'bank.xlsx', null, null, true);
        $this->staff()->post("$url/import", ['file' => $file()])->assertOk()->assertSee('The file has nothing new.');

        // Into an empty bank it comes as it was.
        BankQuestion::query()->delete();
        $page = $this->staff()->post("$url/import", ['file' => $file()])->assertOk()->assertSee('Add this question');
        $json = html_entity_decode(str($page->getContent())->betweenFirst('name="questions" value="', '"')->value());
        $this->staff()->put("$url/import", ['questions' => $json])->assertSessionHas('ok', '1 question added.');
        $q = BankQuestion::sole();
        $this->assertSame([$chapter->id, "Which are right?\ni. one\nii. two", ['i', '30', 'ii'], 'So', true], [$q->chapter_id, $q->body, $q->options, $q->why, $q->in_practice]);
        $this->staff()->put("$url/import", ['questions' => $json])->assertSessionHas('notice');
        $this->staff()->put("$url/import", ['questions' => '[{"body":"x"},7,{"body":"y","options":["a"]},{"options":[]}]'])->assertSessionHas('notice');

        $path = $this->staff()->get("$url?empty=1")->assertOk()->baseResponse->getFile()->getPathname();
        $this->assertCount(2, Sheet::file($path));
        $this->staff()->get("$url/import", self::AJAX)->assertOk()->assertSee('Get an empty file');
    }

    public function test_a_sheet_with_letters_is_read_and_its_mistakes_are_said(): void
    {
        $url = "/staff/lms/bank-excel/{$this->subject->id}/import";
        $rows = [['No', 'প্রশ্ন', 'ক', 'খ', 'গ', 'ঘ', 'সঠিক উত্তর', 'Chapter'], ['1', 'Q one', 'a1', 'b1', 'c1', '', 'খ', 'Nowhere'], ['2', 'Q two', 'a2', 'b2', '', '', 'a2', ''], ['3', 'Q three', 'a', 'b', '', '', 'ঘ', ''], ['4', 'Q four', 'a', 'a', '', '', 'ক', ''], ['5', 'Q one', 'b1', 'x', '', '', '1', '']];
        $this->staff()->post($url, ['text' => implode("\n", array_map(fn ($r) => implode("\t", $r), $rows))])->assertOk()
            ->assertViewHas('read', fn ($read) => array_column($read->new, 'options') === [['b1', 'a1', 'c1'], ['a2', 'b2']] && $read->twice === 1 && count($read->wrong) === 2 && $read->lost === ['Nowhere'])
            ->assertSee('its right answer is not given')->assertSee('the same answer is there twice');
        $this->staff()->post($url, ['text' => "Q\tA\tB\nx\ty\tz"])->assertSessionHasErrors('file');
        $this->staff()->post($url)->assertSessionHasErrors('text');
    }

    public function test_a_question_that_looks_wrong_is_marked_until_it_is_put_right(): void
    {
        $quiz = $this->quiz([], 4);
        [$first, $good, $hard, $upside] = $quiz->questions()->get()->all();
        // Twelve take it. Nearly all choose "Wrong" for the first. The last one only the weak half has right.
        for ($i = 0; $i < 12; $i++) {
            $strong = $i < 6;
            $this->took($quiz, $this->person(10 + $i), [$i === 0 ? 0 : 1, $strong ? 0 : 1 + $i % 3, $strong ? 0 : 1 + $i % 3, $strong ? 1 + $i % 3 : 0]);
        }
        $odd = Work::odd([$this->subject->id]);
        $this->assertSame([$first->id, $upside->id], $odd->keys()->sort()->values()->all());
        $this->assertStringContainsString('"Wrong"', $odd[$first->id]);
        $this->assertStringContainsString('did well', $odd[$upside->id]);
        $this->staff()->get("/staff/lms/quizzes/$quiz->id", self::AJAX)->assertSee('Look again');
        $this->staff()->get("/staff/lms/quiz/$quiz->id")->assertOk();
        $this->staff()->get('/staff/lms/bank?look=odd')->assertSee('Look again 2')->assertSee('Question 0')->assertDontSee('Question 1');
        $this->staff()->get("/staff/lms/bank/{$this->subject->id}/$first->id", self::AJAX)->assertSee('It is right as it is');

        // Another right answer now: what was said of the old one is no more said. The other is looked at and stays.
        $this->staff()->post("/staff/lms/bank/{$this->subject->id}/$first->id", ['body' => $first->body, 'options' => $first->options, 'right' => 1])->assertSessionHasNoErrors();
        $this->staff()->post("/staff/lms/bank-fine/$upside->id")->assertSessionHas('ok');
        $this->assertTrue(Work::odd([$this->subject->id])->isEmpty());
    }

    public function test_all_papers_come_in_a_zip(): void
    {
        $task = $this->task();
        $this->staff()->get("/staff/lms/tasks/$task->id/papers")->assertNotFound();
        foreach ([[$this->mate, 1], [$this->me, 2]] as [$who, $n]) {
            $paper = $task->papers()->create(['student_id' => $who->id, 'first_at' => now(), 'sent_at' => now(), 'times' => 1, 'state' => 'sent']);
            for ($i = 0; $i < $n; $i++) {
                Storage::disk('local')->put($path = "learn/$who->id-$i.pdf", "%PDF $who->id $i");
                $paper->files()->attach(File::create(['path' => $path, 'name' => 'x', 'ext' => 'pdf', 'size' => 10]), ['position' => $i]);
            }
        }
        $this->me->update(['name' => 'Test/Trainee']);
        $this->staff()->get("/staff/lms/tasks/$task->id", self::AJAX)->assertSee('All papers in a ZIP');
        $path = $this->staff()->get("/staff/lms/tasks/$task->id/papers")->assertOk()->baseResponse->getFile()->getPathname();
        $zip = new ZipArchive;
        $zip->open($path);
        $this->assertSame(['ITTC-0001 Test-Trainee 01.pdf', 'ITTC-0001 Test-Trainee 02.pdf', 'ITTC-0002 Trainee 2.pdf'], array_map(fn ($i) => $zip->getNameIndex($i), range(0, $zip->count() - 1)));
        $this->assertSame("%PDF {$this->me->id} 1", $zip->getFromIndex(1));

        File::query()->update(['size' => 100 * 1048576]);
        $this->staff()->get("/staff/lms/tasks/$task->id", self::AJAX)->assertSee('ZIP 2 of 2');
        $this->staff()->get("/staff/lms/tasks/$task->id/papers?part=2")->assertOk();
        $this->staff()->get("/staff/lms/tasks/$task->id/papers?part=3")->assertNotFound();
        $this->flushSession()->get("/staff/lms/tasks/$task->id/papers")->assertRedirect();
    }
}

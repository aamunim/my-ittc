<?php

namespace Tests\Feature;

use App\Models\Learn\Attempt;
use App\Models\Learn\BankQuestion;
use App\Models\Learn\Notice;
use App\Models\Learn\Quiz;
use App\Models\Learn\Student;
use App\Models\Learn\Subject;
use App\Models\Learn\Teacher;
use App\Support\Work;

class LearnQuizTest extends LearnTestCase
{
    private Student $me;

    private Teacher $teacher;

    private Subject $subject;

    private const MANY = "১। পিয়াজেঁর তত্ত্বে স্তর কয়টি?\nক) তিনটি\n*খ) চারটি\nগ) পাঁচটি\nব্যাখ্যা: সংবেদন থেকে শুরু।\nআরও এক লাইন\n\n2. Who wrote of the ZPD?\n(a) Piaget\nb) Bruner\nc) *Vygotsky\n\n৩. ক শ্রেণিতে কতজন?\nক. ২০\n*খ. ৩০";

    protected function setUp(): void
    {
        parent::setUp();
        $this->me = $this->trainee();
        $this->teacher = $this->teacher();
        $this->subject = Subject::create(['name' => 'মনোবিজ্ঞান', 'name_en' => 'Psychology']);
        $this->subject->teachers()->attach($this->teacher);
    }

    private function quiz(array $of = [], int $questions = 3): Quiz
    {
        $quiz = Quiz::create($of + ['subject_id' => $this->subject->id, 'title' => 'কুইজ', 'title_en' => 'Quiz one', 'opens_at' => now()->subHour(), 'closes_at' => now()->addDay(), 'minutes' => 10]);
        for ($i = 0; $i < $questions; $i++) {
            $quiz->questions()->attach(BankQuestion::create(['subject_id' => $this->subject->id, 'body' => "Question $i", 'options' => ['Right', 'Wrong', 'Other'], 'why' => "Because $i"]));
        }

        return $quiz;
    }

    public function test_many_questions_are_read_at_once(): void
    {
        [$good, $bad] = BankQuestion::read(self::MANY);
        $this->assertSame([], $bad);
        $this->assertSame(['পিয়াজেঁর তত্ত্বে স্তর কয়টি?', 'Who wrote of the ZPD?', 'ক শ্রেণিতে কতজন?'], array_column($good, 'body'));
        $this->assertSame([['চারটি', 'তিনটি', 'পাঁচটি'], ['Vygotsky', 'Piaget', 'Bruner'], ['৩০', '২০']], array_column($good, 'options'));
        $this->assertSame("সংবেদন থেকে শুরু।\nআরও এক লাইন", $good[0]['why']);
        // No star, two stars, one option, the same option twice.
        $this->assertSame([1, 2, 3, 4], BankQuestion::read("Q\na) 1\nb) 2\n\nQ\n*a) 1\n*b) 2\n\nQ\n*a) 1\n\nQ\n*a) 1\nb) 1")[1]);
    }

    public function test_a_teacher_fills_the_bank_and_gives_a_quiz(): void
    {
        $url = "/learn/quizzes/bank/{$this->subject->id}";
        $this->as($this->teacher)->get($url)->assertOk();
        $this->post($url, ['many' => "Q\na) 1\nb) 2"])->assertSessionHasErrors('many');
        $this->post($url, ['many' => self::MANY])->assertSessionHas('ok', '3 questions are added.');
        $this->post($url, ['body' => 'Q4', 'options' => ['x', 'y', ''], 'right' => 2])->assertSessionHasErrors('options');
        $this->post($url, ['body' => 'Q4', 'options' => ['x', 'y', ''], 'right' => 1, 'in_practice' => 1])->assertSessionHasNoErrors();
        $this->assertSame(['y', 'x'], BankQuestion::latest('id')->first()->options);
        $this->get('/learn/quizzes/bank')->assertOk()->assertSee('Vygotsky');

        $form = ['title_en' => 'Week 1', 'opens_at' => now()->format('Y-m-d\TH:i'), 'closes_at' => now()->addDay()->format('Y-m-d\TH:i'), 'is_published' => 1, 'counts' => 1, 'draws' => 2];
        $edit = "/learn/quizzes/edit?subject={$this->subject->id}";
        $this->get($edit)->assertOk()->assertSee('Who wrote of the ZPD?');
        $this->post($edit, $form)->assertSessionHasErrors('questions');
        $this->post($edit, ['closes_at' => $form['opens_at'], 'questions' => [1]] + $form)->assertSessionHasErrors('closes_at');
        $this->post($edit, ['questions' => BankQuestion::pluck('id')->all()] + $form)->assertSessionHasNoErrors();
        $quiz = Quiz::sole();
        $this->assertSame(4, $quiz->questions()->count());
        $this->assertSame(1, Notice::of($this->me)->where('kind', 'quiz')->count());
        $this->delete("$url/".$quiz->questions()->value('learn_bank.id'))->assertSessionHas('notice');

        $this->as($this->me)->post("/learn/quizzes/$quiz->id/start");
        $this->assertCount(2, Attempt::sole()->sheet);
        // Once begun, its questions stay.
        $this->as($this->teacher)->post("/learn/quizzes/edit/$quiz->id", ['title' => 'নতুন', 'questions' => [1], 'minutes' => 99] + $form)->assertSessionHasNoErrors();
        $this->assertSame([4, null, 'নতুন'], [$quiz->questions()->count(), $quiz->refresh()->minutes, $quiz->title]);
        $this->delete("/learn/quizzes/$quiz->id")->assertSessionHas('notice');

        $other = $this->teacher(['phone' => '01800000000']);
        $this->as($other)->get("/learn/quizzes/$quiz->id")->assertNotFound();
        $this->get($url)->assertNotFound();
        $this->get('/learn/quizzes/bank')->assertDontSee('Vygotsky');
    }

    public function test_a_trainee_takes_a_quiz_once(): void
    {
        $quiz = $this->quiz();
        $url = "/learn/quizzes/$quiz->id";
        $this->as($this->me)->get('/learn')->assertSee('Quiz one');
        $this->get('/learn/quizzes')->assertOk()->assertSee('Quiz one');
        $this->get($url)->assertOk()->assertSee('3 questions, 10 minutes')->assertDontSee('Question 1');
        $this->post("$url/start")->assertRedirect($url);
        $try = Attempt::sole();
        $page = $this->get($url)->assertOk()->assertSee('Question 1')->assertDontSee('Because');
        $this->assertStringNotContainsString('right', strtolower(preg_replace('/<label.*?<\/label>/s', '', strstr($page->content(), '<fieldset'))));

        // One right, one wrong, one that does not exist.
        $right = $try->sheet[0]['right'];
        $wrong = ($try->sheet[1]['right'] + 1) % 3;
        $answers = "/learn/quizzes/answers/$try->id";
        $this->postJson($answers, ['save' => 1, 'a' => [0 => $right, 2 => 7, 9 => 0]])->assertOk()->assertJson(fn ($j) => $j->where('left', fn ($n) => $n > 590 && $n <= 600));
        $this->assertSame([0 => $right], $try->refresh()->answers);
        $this->post("$url/start");
        $this->assertSame(1, Attempt::count());
        $this->post($answers, ['a' => [0 => $right, 1 => $wrong]])->assertRedirect($url);
        $this->assertSame([1, 3], [$try->refresh()->score, $try->out_of]);
        $this->get($url)->assertSee('Because 0')->assertSee('You did not answer it.');
        $this->postJson($answers, ['save' => 1, 'a' => [1 => $try->sheet[1]['right']]])->assertStatus(410);
        $this->assertSame(1, $try->refresh()->score);

        // The bank changes: the result does not.
        BankQuestion::query()->update(['body' => 'Changed']);
        $this->get($url)->assertDontSee('Changed');
        $mate = $this->trainee(['ittc_id' => '22222222-2222-4222-8222-222222222222', 'code' => 'ITTC-0002']);
        $this->as($mate)->post($answers, ['a' => [0 => 0]])->assertNotFound();
        $this->as($this->teacher)->get($url)->assertOk()->assertSee('1 / 3')->assertSee('On average 33% right.')->assertSee('ITTC-0002');
        $this->staff()->get("/staff/lms/quizzes/$quiz->id")->assertOk()->assertSee('১ / ৩')->assertSee('৩৩%');
        $this->staff()->get('/staff/lms/quizzes')->assertSee('৩৩%');
        $this->assertSame([100, 0, 0], Work::right([$this->subject->id])->sortKeys()->pluck('percent')->sortDesc()->values()->all());
        $this->staff()->get("/staff/lms/quiz/$quiz->id")->assertOk()->assertSee('দিয়ে ফেলেছেন, তাই');
    }

    /** The teacher sends the form again with another closing time. */
    private function closes(Quiz $quiz, $at): void
    {
        $this->as($this->teacher)->post("/learn/quizzes/edit/$quiz->id", ['title_en' => 'Quiz one', 'opens_at' => $quiz->opens_at->format('Y-m-d\TH:i'), 'closes_at' => $at->format('Y-m-d\TH:i'), 'is_published' => 1])->assertSessionHasNoErrors()->assertRedirect();
    }

    public function test_those_taking_it_get_the_new_closing_time(): void
    {
        $this->travelTo(now()->startOfMinute());
        $quiz = $this->quiz(['minutes' => null, 'closes_at' => now()->addMinutes(30)]);
        $late = $this->trainee(['ittc_id' => '22222222-2222-4222-8222-222222222222', 'code' => 'ITTC-0002']);
        $this->as($this->me)->post("/learn/quizzes/$quiz->id/start");
        $try = Attempt::sole();
        $this->closes($quiz, now()->addHours(2));
        $this->assertTrue($try->refresh()->ends_at->equalTo(now()->addHours(2)));
        $this->travel(40)->minutes();
        $this->as($this->me, ['checked_at' => now()->addDay(), 'expires_at' => now()->addDays(2)])->postJson("/learn/quizzes/answers/$try->id", ['save' => 1, 'a' => [0 => 0]])->assertOk()->assertJson(['left' => 80 * 60]);
        // Earlier: at once, but never before now.
        $this->closes($quiz, now()->subMinutes(5));
        $this->assertTrue($try->refresh()->ends_at->equalTo(now()));
        // Whose time had run out stays finished.
        $this->travel(5)->minutes();
        $this->closes($quiz, now()->addHour());
        $this->assertNotNull($try->refresh()->done_at);
        // With minutes they never get more than those.
        $short = $this->quiz(['closes_at' => now()->addMinutes(4)]);
        $this->as($late, ['checked_at' => now()->addDay(), 'expires_at' => now()->addDays(2)])->post("/learn/quizzes/$short->id/start");
        $try = Attempt::where('quiz_id', $short->id)->sole();
        $this->assertTrue($try->ends_at->equalTo(now()->addMinutes(4)));
        $begun = now();
        $this->travel(1)->minutes();
        $this->closes($short, now()->addDay());
        $this->assertTrue($try->refresh()->ends_at->equalTo($begun->addMinutes(10)));
    }

    public function test_time_runs_out(): void
    {
        $quiz = $this->quiz(['tells_now' => false, 'closes_at' => now()->addMinutes(30)]);
        $this->as($this->me, ['checked_at' => now()->addHour(), 'expires_at' => now()->addHours(3)])->post("/learn/quizzes/$quiz->id/start");
        $try = Attempt::sole();
        $this->assertTrue($try->ends_at->equalTo($try->created_at->addMinutes(10)));
        $this->postJson("/learn/quizzes/answers/$try->id", ['save' => 1, 'a' => [0 => $try->sheet[0]['right']]]);
        $this->travel(11)->minutes();
        // Too late for more; what was saved counts.
        $this->post("/learn/quizzes/answers/$try->id", ['a' => [1 => $try->sheet[1]['right']]]);
        $this->assertSame(1, $try->refresh()->score);
        $this->assertTrue($try->done_at->equalTo($try->ends_at));
        $this->get("/learn/quizzes/$quiz->id")->assertSee('once the quiz has closed')->assertDontSee('Because');
        $this->travel(20)->minutes();
        $this->get("/learn/quizzes/$quiz->id")->assertSee('Because 0');

        $mate = $this->trainee(['ittc_id' => '22222222-2222-4222-8222-222222222222', 'code' => 'ITTC-0002']);
        $this->as($mate)->post("/learn/quizzes/$quiz->id/start")->assertSessionHas('notice');
        $this->get("/learn/quizzes/$quiz->id")->assertSee('you did not take it');
        // One who only began is finished when the teacher looks.
        Attempt::create(['quiz_id' => $quiz->id, 'subject_id' => $this->subject->id, 'student_id' => $mate->id, 'sheet' => $try->sheet, 'out_of' => 3, 'ends_at' => now()->subHour()]);
        $this->as($this->teacher)->get("/learn/quizzes/$quiz->id")->assertSee('0 / 3');
    }

    public function test_a_class_on_one_wifi_is_not_one_person(): void
    {
        BankQuestion::create(['subject_id' => $this->subject->id, 'body' => 'Q', 'options' => ['a', 'b'], 'in_practice' => true]);
        $url = "/learn/quizzes/practice/{$this->subject->id}";
        for ($i = 0; $i < 30; $i++) {
            $this->as($this->me)->post($url)->assertRedirect();
        }
        $this->post($url)->assertTooManyRequests();
        $mate = $this->trainee(['ittc_id' => '22222222-2222-4222-8222-222222222222', 'code' => 'ITTC-0002']);
        $this->as($mate)->post($url)->assertRedirect();
    }

    public function test_practice_and_the_fee_rule(): void
    {
        $this->quiz(['opens_at' => now()->addDay(), 'closes_at' => now()->addDays(2)]);
        $this->as($this->me)->post("/learn/quizzes/practice/{$this->subject->id}")->assertNotFound();
        BankQuestion::query()->limit(2)->update(['in_practice' => true]);
        $this->get('/learn/quizzes')->assertSee('2 questions')->assertSee('Practise');
        for ($i = 0; $i < 2; $i++) {
            $this->post("/learn/quizzes/practice/{$this->subject->id}");
        }
        $try = Attempt::sole();
        $this->get("/learn/quizzes/practice/$try->id")->assertOk()->assertSee('Practice: Psychology');
        $this->post("/learn/quizzes/answers/$try->id", ['a' => array_column($try->sheet, 'right')])->assertRedirect("/learn/quizzes/practice/$try->id");
        $this->get("/bn/learn/quizzes/practice/$try->id")->assertSee('২<em> / ২', false);

        $this->fee('limit', ['lesson']);
        $this->me->update(['overdue' => 3000, 'overdue_since' => today()->subDays(20)]);
        foreach (['', '/1', "/practice/$try->id"] as $page) {
            $this->get("/learn/quizzes$page")->assertOk()->assertSee('Closed until the fee is paid');
        }
        $this->post('/learn/quizzes/1/start')->assertForbidden();
    }

    public function test_the_office_gives_a_quiz_and_tidies_the_bank(): void
    {
        $beside = ['X-Requested-With' => 'XMLHttpRequest'];
        $this->staff()->get('/staff/lms/quiz')->assertRedirect('/staff/lms/quizzes/new');
        $this->staff()->get('/staff/lms/quizzes/new', $beside)->assertOk()->assertSee("/staff/lms/quiz?subject={$this->subject->id}")->assertDontSee('<html', false);
        $this->staff()->get('/staff/lms/bank/new', $beside)->assertOk()->assertSee("/staff/lms/bank/{$this->subject->id}");
        $quiz = $this->quiz(['is_published' => false]);
        $this->assertSame(0, Notice::where('kind', 'quiz')->count());
        $this->staff()->post("/staff/lms/quizzes/$quiz->id/flip", ['on' => 1], ['X-Beside' => 'save'])->assertOk();
        $this->assertSame([true, 1], [$quiz->refresh()->is_published, Notice::where('kind', 'quiz')->count()]);
        $this->staff()->get("/staff/lms/quizzes/$quiz->id", $beside)->assertOk()->assertSee($this->me->name);

        $spare = BankQuestion::create(['subject_id' => $this->subject->id, 'body' => 'Spare', 'options' => ['a', 'b'], 'in_practice' => false]);
        $used = $quiz->questions()->first();
        $this->staff()->post('/staff/lms/bank/bulk', ['ids' => [$spare->id], 'do' => 'practice'])->assertSessionHas('ok');
        $this->assertTrue($spare->refresh()->in_practice);
        $this->staff()->post('/staff/lms/bank/bulk', ['ids' => [$used->id], 'do' => 'delete'])->assertSessionHas('notice');
        $this->staff()->post('/staff/lms/bank/bulk', ['ids' => [$used->id, $spare->id], 'do' => 'delete'])->assertSessionHas('ok');
        $this->assertSame([true, false], [$used->exists(), BankQuestion::whereKey($spare->id)->exists()]);
    }

    public function test_the_office_has_the_same_tools(): void
    {
        $url = "/staff/lms/bank/{$this->subject->id}";
        $this->staff()->get('/staff/lms/quizzes')->assertOk();
        $this->staff()->get($url)->assertOk();
        $this->staff()->post($url, ['many' => self::MANY])->assertSessionHas('ok', '৩টি প্রশ্ন যোগ হয়েছে।');
        $this->staff()->get('/staff/lms/bank')->assertOk()->assertSee('Vygotsky');
        $one = BankQuestion::first();
        $this->staff()->get("$url/$one->id")->assertOk()->assertSee('চারটি');
        $new = "/staff/lms/quiz?subject={$this->subject->id}";
        $this->staff()->get($new)->assertOk();
        $this->staff()->post($new, ['title' => 'সাপ্তাহিক', 'opens_at' => now()->subHour()->format('Y-m-d\TH:i'), 'closes_at' => now()->addDay()->format('Y-m-d\TH:i'), 'questions' => [$one->id]])->assertSessionHasNoErrors();
        $quiz = Quiz::sole();
        $this->staff()->get('/staff/lms/quizzes')->assertSee('সাপ্তাহিক');
        $this->staff()->delete("$url/$one->id")->assertSessionHas('notice');
        $this->staff()->delete("/staff/lms/quiz/$quiz->id")->assertSessionHas('ok');
        $this->staff()->delete("$url/$one->id")->assertSessionHas('ok');
    }
}

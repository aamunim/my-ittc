<?php

namespace Tests\Feature;

use App\Models\Learn\Batch;
use App\Models\Learn\Grade;
use App\Models\Learn\RollCall;
use App\Models\Learn\Student;
use App\Models\Learn\Subject;
use App\Support\Gradebook;
use App\Support\Results;
use App\Support\Sheet;
use Illuminate\Http\UploadedFile;

class LearnResultTest extends LearnTestCase
{
    private Batch $batch;

    /** @var array<Student> */
    private array $people;

    /** @var array<Subject> */
    private array $subjects;

    protected function setUp(): void
    {
        parent::setUp();
        $this->batch = Batch::create(['course' => 'B.Ed', 'name' => '2026']);
        foreach ([1, 2, 3, 4] as $i) {
            $this->people[$i] = $this->trainee(['batch_id' => $this->batch->id, 'ittc_id' => sprintf('22222222-2222-4222-8222-%012d', $i), 'code' => "ITTC-000$i", 'name' => "Trainee $i"]);
        }
        foreach (['Psychology', 'Skills', 'History'] as $i => $name) {
            $this->subjects[$i] = Subject::create(['name' => "বিষয় $i", 'name_en' => $name, 'position' => $i, 'is_published' => true]);
        }
        Subject::create(['name' => 'অন্য', 'name_en' => 'Other course', 'is_published' => true])->batches()->attach(Batch::create(['course' => 'M.Ed', 'name' => '2026']));
    }

    /** {trainee: [total in the first subject, in the second]}, a null has no result. */
    private function publish(array $totals): void
    {
        foreach ($totals as $i => $of) {
            foreach ($of as $k => $total) {
                if ($total !== null) {
                    Grade::create(['subject_id' => $this->subjects[$k]->id, 'student_id' => $this->people[$i]->id, 'typed' => ['mid' => $total - 50], 'published_at' => now(),
                        'published' => ['parts' => ['task' => 15, 'quiz' => 5, 'mid' => $total - 50, 'practice' => 30], 'split' => Gradebook::SPLIT, 'total' => $total]]);
                }
            }
        }
    }

    private function rules(array $of = []): array
    {
        return $of + ['on' => 1, 'pass' => '60', 'marks' => ['A+' => '80', 'A' => '70', 'B' => '60'] + array_fill_keys(array_keys(Results::GRADES), '')];
    }

    public function test_the_rules_of_the_grades(): void
    {
        $url = '/staff/lms/results/rules';
        $this->assertFalse(Results::rules()->on);
        $this->staff()->get($url)->assertOk();
        foreach ([['pass' => 'x'], ['pass' => '101'], ['pass' => '50'], ['marks' => ['A+' => '70', 'A' => '70']], ['marks' => []], ['marks' => ['A' => '7x']]] as $bad) {
            $this->put($url, $this->rules($bad))->assertSessionHasErrors('marks');
        }
        $this->put($url, $this->rules(['pass' => '৬০']))->assertSessionHasNoErrors();
        $this->assertSame(['A+' => 80, 'A' => 70, 'B' => 60], Results::rules()->marks);
        $this->assertSame(['A+', 'A', 'B', 'F'], array_map(Results::grade(...), [80, 79.9, 60, 59.9]));
        $this->get('/staff/lms/settings?page=marks')->assertOk()->assertSee('A+ ৮০');

        // Trainees see the grade beside the marks only while the rules are on.
        $this->publish([1 => [72]]);
        $this->as($this->people[1])->get('/learn/marks')->assertSee('Grade A, published');
        $this->staff()->put($url, $this->rules(['on' => null]))->assertSessionHasNoErrors();
        $this->as($this->people[1])->get('/learn/marks')->assertDontSee('Grade A')->assertSee('Published ');
    }

    public function test_averages_places_and_who_passed(): void
    {
        $this->publish([1 => [70, 75], 2 => [80, 65], 3 => [90, 55], 4 => [60, null]]);
        $look = fn () => Results::of($this->batch, Results::people($this->batch))->rows->map(fn ($r) => [$r->sum, $r->average, $r->grade, $r->passed, $r->place])->all();
        $this->assertSame([[145.0, 72.5, null, null, 1], [145.0, 72.5, null, null, 1], [145.0, 72.5, null, null, 1], [null, null, null, null, null]], $look());
        Results::saveRules($this->rules());
        $this->assertSame([[145.0, 72.5, 'A', true, 1], [145.0, 72.5, 'A', true, 1], [145.0, 72.5, 'F', false, null], [null, null, null, null, null]], $look());
        Results::saveRules($this->rules(['optional' => 1]));
        $this->assertSame([60.0, 60.0, 'B', true, 3], $look()[3]);

        $of = Results::of($this->batch, collect([$this->people[1]]));
        $this->assertSame(['Psychology', 'Skills'], $of->subjects->pluck('name_en')->all());
        $this->assertSame(['History'], $of->waiting->pluck('name_en')->all());

        // Once a whole batch has left, its results are still there.
        Student::query()->update(['is_active' => false]);
        $this->assertCount(4, Results::people($this->batch));
    }

    public function test_the_result_sheet(): void
    {
        $url = '/staff/lms/results/sheet';
        $this->staff()->get($url)->assertOk()->assertSee('B.Ed, 2026')->assertSee('Trainee 1')->assertSee('Not published yet')->assertDontSee('Other course');
        $this->publish([1 => [70, 75], 2 => [80, 55]]);
        Results::saveRules($this->rules());
        RollCall::create(['subject_id' => $this->subjects[0]->id, 'day' => today(), 'starts_at' => '09:30', 'who' => 'x'])->students()->attach([$this->people[2]->id => ['state' => 'p']]);
        $page = $this->get("$url?batch={$this->batch->id}&student={$this->people[2]->id}")->assertOk()->assertSeeInOrder(['Result sheet', 'Trainee 2', 'Psychology', 'Skills', 'History', 'Not published yet', '100%', 'Not passed', 'Examination committee', 'Principal']);
        $this->assertSame(1, substr_count($page->getContent(), '<article'));
        $this->assertSame(4, substr_count($this->get("$url?batch={$this->batch->id}&student=all")->getContent(), '<article'));

        // What it shows is kept, and ours among the signatures are printed in the language of the paper.
        $this->put('/staff/lms/results/result', ['lang' => 'bn', 'grade' => 1, 'signs' => ['অধ্যক্ষ', 'Md. <Someone>', '']], ['X-Beside' => 'save', 'Accept' => 'application/json'])->assertOk();
        $this->assertSame(['Principal', 'Md. <Someone>', ''], Results::options('result')['signs']);
        $paper = explode('id="papers"', $this->get("$url?batch={$this->batch->id}&student={$this->people[2]->id}")->getContent())[1];
        $this->assertStringContainsString('ফলের পত্র', $paper);
        $this->assertStringContainsString('অনুত্তীর্ণ', $paper);
        $this->assertStringContainsString('Md. &lt;Someone&gt;', $paper);
        $this->assertStringNotContainsString('এখনো প্রকাশ হয়নি', $paper);
        $this->put('/staff/lms/results/other', [])->assertNotFound();

        $this->people[2]->update(['is_active' => false]);
        $this->get("$url?batch={$this->batch->id}&student={$this->people[2]->id}")->assertSee('৬৭.৫');
    }

    public function test_a_trainee_s_own_result_sheet_on_the_web_and_in_the_app(): void
    {
        $me = $this->people[2];
        $app = fn (string $url = '/learn/marks/sheet') => $this->as($me)->getJson($url)->assertOk();
        // Nothing is published for this one yet.
        $this->as($me)->get('/learn/marks/sheet')->assertRedirect('/learn/marks');
        $app('/learn/marks')->assertJsonPath('sheet', false);

        $this->publish([1 => [90, 91], 2 => [75, 60], 3 => [55]]);
        $app('/learn/marks')->assertJsonPath('sheet', true);
        $page = $app()->assertJsonPath('page', 'sheet')->assertJsonPath('title', 'Result sheet')->assertJsonPath('facts.0.text', 'Trainee 2')->json();
        $this->assertSame(['Assignments', 'Quizzes', 'Mid-term', 'Practice Teaching', 'Total'], array_map(fn ($h) => $h['name'], $page['head']));
        $this->assertSame([['Psychology', ['15', '5', '25', '30', '75'], null], ['Skills', ['15', '5', '10', '30', '60'], null], ['History', [], 'Not published yet']], array_map(fn ($r) => [$r['name'], $r['cells'], $r['wait']], $page['rows']));
        $this->assertSame([['Average', '67.5'], ['Attendance', '–']], array_map(fn ($s) => [$s['name'], $s['text']], $page['sums']));
        $this->assertSame(['Examination committee', 'Principal'], $page['signs']);

        // With grades: one subject under the pass mark, and the office leaves some of it out.
        Results::saveRules($this->rules(['pass' => '65', 'marks' => ['A' => '70', 'B' => '65']]));
        Results::saveOptions('result', ['grade' => 1, 'signs' => ['', '', '']]);
        $page = $app()->json();
        $this->assertSame(['75', 'A', false, '60', 'F', true], [...array_slice($page['rows'][0]['cells'], -2), $page['rows'][0]['bad'], ...array_slice($page['rows'][1]['cells'], -2), $page['rows'][1]['bad']]);
        $this->assertSame([['Average', '67.5'], ['Grade', 'F'], ['Result', 'Not passed']], array_map(fn ($s) => [$s['name'], $s['text']], $page['sums']));
        $this->assertCount(2, $page['rows']);
        $this->assertSame([], $page['signs']);
        $this->as($me)->get('/learn/marks')->assertSee('/learn/marks/sheet');
        $this->as($me)->get('/learn/marks/sheet')->assertOk()->assertSeeInOrder(['Trainee 2', 'Psychology', '75', 'Not passed'])->assertDontSee('Trainee 1');
        $this->as($me)->get('/bn/learn/marks/sheet')->assertOk()->assertSee('৬৭.৫');

        // An overdue fee shuts it with the other marks; a teacher has none.
        $this->fee('limit', ['lesson']);
        $me->update(['overdue' => 5000, 'overdue_since' => today()->subDays(60)]);
        $app()->assertJsonPath('shut', true);
        $this->as($this->teacher())->get('/learn/marks/sheet')->assertRedirect('/learn/marks');
    }

    public function test_the_tabulation_sheet_and_its_excel_file(): void
    {
        $url = '/staff/lms/results/tabulation';
        $this->staff()->get($url)->assertOk()->assertDontSee('<article', false);
        $this->publish([1 => [70, 75], 2 => [80, 55], 3 => [90, 91]]);
        Results::saveRules($this->rules());
        $this->get($url)->assertOk()->assertSeeInOrder(['Tabulation sheet', 'Psychology', 'Skills', 'Trainee 1', '145', '72.5', 'Class average', '80', '73.7', 'Highest', '90', '91', 'Prepared by', 'Passed: 2, Not passed: 1', 'Page 1 of 1'])->assertDontSee('>Qz', false);
        $rows = Sheet::file($this->get("$url/{$this->batch->id}/excel")->assertOk()->getFile()->getPathname());
        $this->assertSame(['ITTC-0001', 'Trainee 1', '70', 'A', '75', 'A', '145', '72.5', 'A', '2', 'উত্তীর্ণ'], $rows[1]);
        $this->assertSame(['ITTC-0002', 'Trainee 2', '80', 'A+', '55', 'F', '135', '67.5', 'F', '', 'অনুত্তীর্ণ'], $rows[2]);
        $this->assertCount(count($rows[0]), $rows[4]);

        $this->put('/staff/lms/results/tabulation', ['lang' => 'en', 'parts' => 1])->assertSessionHasNoErrors();
        $this->get($url)->assertSee('>Qz', false)->assertDontSee('<th>Grade', false);
        foreach (range(5, 30) as $i) {
            $this->trainee(['batch_id' => $this->batch->id, 'ittc_id' => sprintf('22222222-2222-4222-8222-%012d', $i), 'code' => sprintf('ITTC-%04d', $i)]);
        }
        $page = $this->get($url)->assertSee('Page 2 of 2')->getContent();
        $this->assertSame([2, 1], [substr_count($page, '<article'), substr_count($page, '<tfoot')]);
    }

    public function test_published_marks_are_locked_until_the_office_opens_them(): void
    {
        [$subject, $me, $mate] = [$this->subjects[0], $this->people[1], $this->people[2]];
        $subject->teachers()->attach($teacher = $this->teacher());
        $office = "/staff/lms/grades/$subject->id/{$this->batch->id}";
        $desk = "/learn/marks/$subject->id/{$this->batch->id}";
        $full = fn ($mid) => ['task' => '15', 'quiz' => '5', 'mid' => $mid, 'practice' => '30'];
        $mid = fn (Student $s) => Grade::where('student_id', $s->id)->value('typed')['mid'];
        $this->staff()->put($office, ['marks' => [$me->id => $full('20')]]);
        $this->post("$office/publish")->assertSessionHas('ok');
        $this->get("/staff/lms/grades?subject=$subject->id")->assertSee('readonly', false)->assertSee("$office/open", false);

        // Nobody changes a locked one, and nothing else of that form is kept; the others are free.
        $this->put($office, ['some' => 1, 'marks' => [$me->id => ['mid' => '25']]])->assertSessionHasErrors('marks');
        $this->as($teacher)->put($desk, ['marks' => [$mate->id => $full('18'), $me->id => $full('25')]])->assertSessionHasErrors('marks');
        $this->assertSame(1, Grade::count());
        $this->put($desk, ['marks' => [$me->id => $full('20'), $mate->id => $full('18')]])->assertSessionHasNoErrors();
        $this->assertEquals([20, 18], [$mid($me), $mid($mate)]);
        $this->get("/learn/marks?subject=$subject->id")->assertSee('Published marks are locked.');

        $this->staff()->post("$office/open", ['open' => 1])->assertSessionHas('ok');
        $this->as($teacher)->put($desk, ['marks' => [$me->id => $full('25')]])->assertSessionHasNoErrors();
        $this->assertEquals(25, $mid($me));
        $this->staff()->post("$office/publish", ['why' => 'Counted again'])->assertSessionHas('ok');
        $this->put($office, ['some' => 1, 'marks' => [$me->id => ['mid' => '26']]])->assertSessionHasErrors('marks');
        $this->post("$office/open", ['open' => 1]);
        $this->post("$office/open", ['open' => 0]);
        $this->put($office, ['some' => 1, 'marks' => [$me->id => ['mid' => '26']]])->assertSessionHasErrors('marks');
        $this->assertEquals(75, Grade::where('student_id', $me->id)->sole()->published['total']);
    }

    public function test_marks_from_excel(): void
    {
        $subject = $this->subjects[0];
        $url = "/staff/lms/grades/$subject->id/{$this->batch->id}";
        $this->staff()->get("$url/import")->assertOk();
        [$path] = Sheet::make([['Sl', 'Roll', 'Name', 'Mid Term (30)', 'Extra'], [1, 'ITTC-0001', 'Trainee 1', 24.5, 9], [2, 'ittc-0002', 'Trainee 2', 31, 9], [3, 'ITTC-0003', 'Trainee 3', 'absent', 9], [4, 'ITTC-0009', 'Nobody', 12, 9], [5, 'ITTC-0004', 'Trainee 4', '', 9]]);
        $page = $this->post("$url/import", ['part' => 'mid', 'file' => new UploadedFile($path, 'mid.xlsx', null, null, true)])->assertOk()
            ->assertSee('২৪.৫')->assertSee('৩১, কিন্তু সর্বোচ্চ ৩০')->assertSee('absent')->assertSee('এই ব্যাচে নেই')->getContent();
        $this->assertSame(0, Grade::count());
        preg_match('/name="marks" value="([^"]+)"/', $page, $m);
        $this->put($url, ['some' => 1, 'marks' => html_entity_decode($m[1])])->assertRedirect(route('staff.lms.grades', ['subject' => $subject->id, 'batch' => $this->batch->id]))->assertSessionHas('ok');
        $this->assertEquals(['mid' => 24.5], Grade::sole()->typed);

        // Without a heading, and with the roll as Excel leaves it; the same mark again changes nothing.
        $this->post("$url/import", ['part' => 'mid', 'text' => "1\t24.5\n2\t২২\n2\t20"])->assertOk()->assertSee('Trainee 2')->assertDontSee('Trainee 1')->assertSee('দুবার আছে');
        $this->post("$url/import", ['part' => 'mid', 'text' => "1\t20\t25\n2\t21\t26"])->assertSessionHasErrors('file');
        // A title over the headings.
        $this->post("$url/import", ['part' => 'mid', 'text' => "Mid-term marks\t\t\t\nSl\tRoll\tName\tMark\n1\tITTC-0002\tTrainee 2\t19\n2\tITTC-0003\tTrainee 3\t17"])->assertOk()->assertSee('<b>১৯</b>', false)->assertSee('<b>১৭</b>', false);
        // The number of a row is not taken for a roll.
        $this->post("$url/import", ['part' => 'mid', 'text' => "1\t2\t20\n2\t4\t21"])->assertSessionHasErrors('file');
        $this->post("$url/import", ['part' => 'mid', 'text' => "Sl\tRoll\tMid-term\n1\t2\t20\n3\t4\t21"])->assertOk()->assertSee('Trainee 4')->assertDontSee('Trainee 3')->assertDontSee('Trainee 1');
        $this->post("$url/import", ['part' => 'mid', 'text' => "77\t20"])->assertSessionHasErrors('file');
        $this->post("$url/import", ['part' => 'mid'])->assertSessionHasErrors('text');
        $this->post("$url/import", ['part' => 'other', 'text' => '1'])->assertSessionHasErrors('part');
    }
}

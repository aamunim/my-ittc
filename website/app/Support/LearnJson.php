<?php

namespace App\Support;

use App\Http\Controllers\Learn\WorkController;
use App\Models\Learn\Answer;
use App\Models\Learn\Attempt;
use App\Models\Learn\ClassTime;
use App\Models\Learn\File;
use App\Models\Learn\Lesson;
use App\Models\Learn\Material;
use App\Models\Learn\MeetDay;
use App\Models\Learn\Notice;
use App\Models\Learn\Post;
use App\Models\Learn\Question;
use App\Models\Learn\Quiz;
use App\Models\Learn\Recording;
use App\Models\Learn\RollCall;
use App\Models\Learn\Subject;
use App\Models\Learn\Task;
use App\Models\Learn\Taught;
use Carbon\CarbonImmutable;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Pagination\LengthAwarePaginator;
use Illuminate\Support\Collection;
use Illuminate\View\View;

/**
 * The trainee's pages as data (a teacher's: LearnTeacherJson), for the MY ITTC app, which draws them itself. The addresses, the controllers and so
 * the rules are the pages' own: asked for with "Accept: application/json", a page answers with what it would show.
 *
 * Words, numbers and days come ready in the page's language. A "row" is a line of a list: {go, title, sub, tag, tone}.
 * "go" is [page, id], as in the notices. A tone is g, y, r, b or nothing; a colour is 0 to 4, the subject's own.
 */
class LearnJson
{
    /** Called for every page of the LMS and the teachers' repository before it is drawn. */
    public static function instead(View $view): void
    {
        if (! request()->expectsJson()) {
            return;
        }
        $me = Learn::me();
        [$area, $page] = explode('.', $view->name(), 2);
        if (! $me) {
            // Before the sign-in: a teacher signs in on the app's own page.
            if (in_array($page, ['login', 'password'])) {
                throw new HttpResponseException(self::say(['page' => $page, 'open' => (bool) ($view->getData()['open'] ?? true), 'csrf' => csrf_token()]));
            }

            return;
        }
        $of = $area === 'teachers' ? RepoJson::class : ($me->isTeacher() ? LearnTeacherJson::class : self::class);
        if (! method_exists($of, $as = 'page'.str_replace('-', '', ucwords(preg_replace('~^teacher\.~', '', $page), '-')))) {
            return;
        }
        $data = $of::$as($view->getData()) + ['page' => ($area === 'teachers' ? 'repo.' : '').$page, 'csrf' => csrf_token(), 'unread' => (int) view()->shared('unread'), 'fee' => $of::fee()];
        throw new HttpResponseException(self::say($data));
    }

    /** What a form answers with: the words to show, and the page it leads to. */
    public static function done(Request $request, RedirectResponse $to): JsonResponse
    {
        // Sent back to the form with what is wrong: said as any other mistake in a form.
        $errors = $request->session()->pull('errors')?->getBag('default');
        if ($errors?->isNotEmpty()) {
            $request->session()->forget('_old_input');

            return static::say(['message' => $errors->first(), 'errors' => $errors->messages()], 422);
        }
        $path = preg_replace('~^/(?:bn/)?~', '', substr($to->getTargetUrl(), strlen(url()->to('/'))));

        return static::say(['ok' => $request->session()->pull('ok'), 'notice' => $request->session()->pull('notice'), 'to' => $path]);
    }

    protected static function say(array $data, int $status = 200): JsonResponse
    {
        return response()->json($data, $status, options: JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)->header('Cache-Control', 'no-store, private');
    }

    // ---- the pages

    protected static function pageToday(array $d): array
    {
        $me = Learn::me();
        if ($me->feeAct() === 'lock') {
            return static::pageClosed(['title' => __('Closed until the fee is paid')]);
        }
        $next = $d['next'];

        return [
            'name' => $me->called(), 'ask' => $d['ask'],
            'week' => array_map(fn ($day) => ['day' => $day[0]->toDateString(), 'did' => $day[1]], $d['week']),
            'next' => $next ? ['go' => ['lesson', $next->id], 'title' => $next->t('title'), 'sub' => $next->about(), 'subject' => static::subject($next->chapter->subject, $d['done'])] : null,
            'lessons_shut' => $me->shut('lesson'),
            'tasks' => ['count' => $d['tasks']->count(), 'rows' => static::list($d['tasks']->take(5), static::task(...))],
            'quizzes' => ['count' => $d['quizzes']->count(), 'rows' => static::list($d['quizzes']->take(3), static::quiz(...))],
            'classes' => static::classes($d['classes'], today()->toDateString(), $d['came']),
            'subjects' => static::list($d['subjects'], fn ($s) => static::subject($s, $d['done'])),
            'materials' => $me->shut('lesson') ? [] : static::list($d['materials'], static::material(...)),
            'attendance' => ['part' => $d['here'], 'need' => RollCall::LOW],
            'finished' => ['done' => $d['done']->sum('done'), 'all' => $d['done']->sum('lessons')],
            'news' => $d['news'] ? static::news($d['news']) : null,
        ];
    }

    /** What is drawn as it comes: the kinds are say, sum, counts, rows and press. */
    protected static function pageBlocks(array $d): array
    {
        return ['title' => $d['title'], 'sub' => $d['sub'], 'again' => $d['again'], 'blocks' => array_map(fn ($b) => array_diff_key($b, ['web' => 1]), $d['blocks'])];
    }

    protected static function pageClosed(array $d): array
    {
        $phone = app(Site::class)->get('phone');

        return ['shut' => true, 'title' => $d['title'], 'text' => __(':amount is overdue. It opens by itself about a minute after you pay.', ['amount' => Local::money(Learn::me()->overdue)]),
            'phone' => $phone ? ['text' => $phone, 'dial' => '+'.Site::dial($phone)] : null];
    }

    protected static function pageRoutine(array $d): array
    {
        return [
            'title' => __(':from to :to', ['from' => Local::shortDate($d['from']), 'to' => Local::shortDate($d['from']->addDays(6))]),
            'before' => $d['from']->subWeek()->toDateString(), 'after' => $d['from']->addWeek()->toDateString(),
            'days' => $d['days']->filter->isNotEmpty()->map(fn ($classes, $date) => ['title' => Learn::day($day = CarbonImmutable::parse($date)), 'sub' => Local::shortDate($day), 'today' => $day->isToday(), 'classes' => static::classes($classes, $date)])->values(),
        ];
    }

    protected static function pageSubjects(array $d): array
    {
        return ['batch' => Learn::me()->batch?->label(), 'subjects' => static::list($d['subjects'], fn ($s) => static::subject($s, $d['done']))];
    }

    /** One of its tabs. */
    protected static function pageSubject(array $d): array
    {
        $isNew = fn (Lesson $l) => $l->isOpen() && ! in_array($l->id, $d['finished']);
        $next = $d['chapters']->flatMap->lessons->first($isNew);

        return ['subject' => static::subject($d['subject'], collect([$d['subject']->id => $d['done']])), 'tab' => $d['tab']] + match ($d['tab']) {
            'materials' => ['rows' => static::list($d['materials'], fn ($m) => static::material($m, false))],
            'work' => ['rows' => static::list($d['tasks'], static::task(...))],
            'questions' => ['questions' => static::list($d['questions'], static::question(...))],
            'recordings' => ['rows' => static::list($d['recordings'], static::recording(...))],
            default => ['chapters' => static::list($d['chapters'], fn ($c) => [
                'title' => $c->t('title'), 'here' => (bool) $next && $c->lessons->contains($next), 'done' => $c->lessons->whereIn('id', $d['finished'])->count(),
                'lessons' => static::list($c->lessons, fn ($l) => static::lesson($l, $d['finished'], $l->is($next))),
            ])],
        };
    }

    protected static function pageLesson(array $d): array
    {
        $l = $d['lesson'];

        return [
            'id' => $l->id, 'title' => $l->t('title'), 'sub' => $l->chapter->t('title').', '.$l->about(), 'subject' => ['id' => $d['subject']->id, 'name' => $d['subject']->t('name'), 'colour' => static::colour($d['subject'])],
            'video' => $l->kind === 'video' ? Video::id($l->link) : null, 'file' => $l->kind === 'file' && $l->file ? static::file($l->file, route('learn.lesson.file', $l->id), true) : null,
            'body' => $l->body, 'done' => $d['mine']?->done_at !== null, 'note' => $d['mine']?->note,
            'next' => $d['next'] ? ['go' => ['lesson', $d['next']->id], 'title' => $d['next']->t('title')] : null,
            'chapter' => static::list($d['chapter'], fn ($one) => static::lesson($one, $d['finished'], $one->is($l))),
            'materials' => static::list($d['materials'], fn ($m) => static::material($m, false)), 'questions' => static::list($d['questions'], static::question(...)),
        ];
    }

    protected static function pageRecording(array $d): array
    {
        $one = $d['one'];

        return static::recording($one) + ['subject' => ['id' => $one->subject_id, 'name' => $one->subject->t('name'), 'colour' => static::colour($one->subject)],
            'video' => $one->video(), 'drive' => $one->drive(), 'parts' => array_map(fn ($p) => ['at' => $p[0], 'clock' => Local::digits(Recording::clock($p[0])), 'name' => $p[1]], $one->parts ?? []), 'others' => static::list($d['others'], static::recording(...))];
    }

    protected static function recording(Recording $r): array
    {
        return static::row(['recording', $r->id], $r->title(), $r->when(), of: $r->subject);
    }

    protected static function pageMaterials(array $d): array
    {
        return static::pages($d['found'], fn ($m) => static::material($m) + ['starred' => $d['starred']->contains($m->id)])
            + ['kinds' => [['', __('All')], ...array_map(fn ($k, $of) => [$k, __($of[2])], array_keys(Material::KINDS), Material::KINDS), ['saved', __('Saved')]]];
    }

    protected static function pageMaterial(array $d): array
    {
        $m = $d['material'];
        $may = $m->is_downloadable || Learn::me()->isTeacher();
        $whole = $m->source ?? $m->file;

        return static::material($m) + [
            'id' => $m->id, 'starred' => (bool) $d['mine']?->is_starred, 'body' => $m->kind === 'note' ? $m->body : null, 'link' => $m->kind === 'link' ? $m->link : null,
            'file' => $m->file ? static::file($m->file, route('learn.material.file', $m->id), $may) : null,
            'download' => $may && $whole ? static::file($whole, route('learn.material.file', [$m->id, 'download' => 1]), true) : null,
            'wait' => $m->file || in_array($m->kind, ['note', 'link']) ? null : ($may ? __('This file cannot be read here. Please download it and open it with its own app.') : __('This file cannot be read here yet. The college will add its PDF.')),
        ];
    }

    protected static function pageWork(array $d): array
    {
        return ['waiting' => static::list($d['waiting'], static::task(...))] + static::pages($d['rest'], static::task(...));
    }

    protected static function pageTask(array $d): array
    {
        [$t, $mine] = [$d['task'], $d['mine']];
        $takes = $t->takes($mine);
        $shown = (bool) $mine?->isShown();
        $shut = Learn::me()->shut('submit');

        return [
            'id' => $t->id, 'title' => $t->t('title'), 'sub' => $t->subject->t('name').'. '.__('Last day :day', ['day' => Local::date($t->due_on)]), 'colour' => static::colour($t->subject),
            'body' => $t->body, 'file' => $t->file ? static::file($t->file, route('learn.task.file', $t->id), true) : null,
            'rubric' => array_map(fn ($line, $i) => ['name' => $line[0], 'most' => Local::digits($line[1]), 'got' => $shown && $mine->state === 'done' ? Local::digits($mine->marks[$i] ?? 0) : null, 'part' => (int) (100 * ($shown ? $mine->marks[$i] ?? 0 : 0) / max(1, $line[1]))], $t->rubric, array_keys($t->rubric)),
            'points' => Local::digits($t->points()),
            // none, sent, back, done, or hidden: marked, but not to be seen until the fee is paid
            'state' => match (true) {
                ! $mine => 'none', $mine->state === 'back' => 'back', $mine->state !== 'done' => 'sent', $shown => 'done', default => 'hidden'
            },
            'sent' => $mine ? ['at' => $mine->sentAt(), 'number' => $mine->number(), 'pages' => static::list($mine->files, fn ($f) => ['id' => $f->id] + static::file($f, route('learn.paper.page', [$mine->id, $f->id]), true))] : null,
            'submit' => ['open' => $takes && ! $shut, 'shut' => $takes && $shut, 'mb' => $d['cap'], 'most' => WorkController::PAGES,
                'late' => ! $mine && $t->lateBy() && $takes ? (Learn::late() === 'cut' ? __('The last day is over. :n% is cut for each day.', ['n' => Local::digits(Learn::CUT)]) : __('The last day is over, but it is still taken.')) : null],
            'result' => $shown ? [
                'score' => $mine->state === 'done' ? Local::digits($mine->score) : null, 'cut' => $mine->cut ? __(':late, so :n% is cut.', ['late' => $mine->late() ?? __('Late'), 'n' => Local::digits($mine->cut)]) : null,
                'comment' => $mine->comment, 'voice' => $mine->voice_id ? route('learn.paper.voice', $mine->id).'?v='.$mine->voice_id : null,
                'pins' => $mine->pins ?? [], // [{f: file, p: page of a PDF, x, y: 0 to 1, k: ok, no or c, t: words}]
            ] : null,
        ];
    }

    protected static function pageQuizzes(array $d): array
    {
        return ['open' => static::list($d['open'], static::quiz(...)), 'practice' => static::list($d['practice'], fn ($s) => ['id' => $s->id, 'name' => $s->t('name'), 'colour' => static::colour($s), 'sub' => trans_choice(':n question|:n questions', $s->bank_count, ['n' => Local::digits($s->bank_count)])])]
            + static::pages($d['rest'], static::quiz(...));
    }

    /** Before it. */
    protected static function pageQuiz(array $d): array
    {
        $z = $d['quiz'];
        $rules = [
            $z->minutes ? __('The time runs from when you press Start, also if you close the page.') : null, __('Your answers are saved as you choose them.'), $z->once(),
            $z->tells_now ? __('You see the right answers when you finish.') : __('You see the right answers once the quiz has closed.'), $z->counts ? __('It counts towards the in-course total.') : null,
        ];

        return ['id' => $z->id, 'title' => $z->t('title'), 'sub' => $z->subject->t('name').', '.$z->about(), 'open' => $z->isOpen(),
            'rules' => $z->isOpen() ? array_values(array_filter($rules)) : [$z->opens_at->isFuture() ? __('It is not open yet.') : __('It has closed, and you did not take it.')]];
    }

    /** During it. Which option is right is not said. */
    protected static function pageAnswer(array $d): array
    {
        $a = $d['attempt'];

        return ['attempt' => $a->id, 'title' => $d['title'], 'left' => $d['left'], 'questions' => array_map(fn ($q, $i) => ['body' => $q['body'], 'options' => $q['options'], 'mine' => $a->answers[$i] ?? null], $a->sheet, array_keys($a->sheet))];
    }

    /** After it. */
    protected static function pageResult(array $d): array
    {
        $a = $d['attempt'];
        $part = (int) round(100 * $a->score / max(1, $a->out_of));

        return [
            'title' => $d['title'], 'score' => Local::digits($a->score), 'of' => Local::digits($a->out_of), 'part' => $part, 'practice' => $a->quiz_id ? null : $a->subject_id,
            'words' => $part >= 80 ? __('Very well done') : ($part >= 50 ? __('Good. A little more practice') : __('Read the lessons again, and it will be better')),
            'later' => $a->tells() ? null : __('The right answers show here once the quiz has closed: :at.', ['at' => Quiz::at($a->quiz->tellsAt())]),
            'answers' => $a->tells() ? static::answers($a, $d['again']) : [],
        ];
    }

    protected static function pageMarks(array $d): array
    {
        $counts = fn ($counts) => $counts ? __('counts towards the total') : __('practice only');

        return [
            'sheet' => $d['sheet'],
            'grades' => static::list($d['grades'], fn ($g) => ['subject' => $g->subject->t('name'), 'colour' => static::colour($g->subject), 'total' => Gradebook::show($g->published['total']), 'part' => (int) round($g->published['total']), 'on' => Results::said($g),
                'parts' => array_map(fn ($part, $most) => ['name' => Gradebook::names()[$part] ?? $part, 'got' => Gradebook::show($g->published['parts'][$part]), 'most' => Local::digits($most), 'part' => (int) min(100, 100 * ($g->published['parts'][$part] ?? 0) / max(1, $most))], array_keys($g->published['split']), $g->published['split'])]),
            'tasks' => static::list($d['papers'], fn ($p) => static::row(['task', $p->task_id], $p->task->t('title'), $p->task->subject->t('name').', '.$counts($p->task->counts), [$p->outOf(), 'g'], $p->task->subject)),
            'quizzes' => static::list($d['attempts'], fn ($a) => static::row(['quiz', $a->quiz_id], $a->quiz->t('title'), $a->quiz->subject->t('name').', '.$counts($a->quiz->counts), [$a->outOf(), 'g'], $a->quiz->subject)),
        ];
    }

    /** The result sheet as a table: a head, and a row for each subject with a cell under each of it, or why it has none. */
    protected static function pageSheet(array $d): array
    {
        [$result, $rules, $options] = [$d['result'], $d['rules'], $d['options']];
        $row = $result->rows[0];
        $grades = $options['grade'] && $rules->on;
        $most = Results::most($row->marks);
        $wait = fn ($s, $why) => ['name' => $s->t('name'), 'cells' => [], 'bad' => false, 'wait' => $why];
        $line = function ($s) use ($row, $result, $rules, $grades, $most, $wait) {
            if (! $mark = $row->marks[$s->id] ?? null) {
                return $wait($s, __('No result yet'));
            }
            $part = fn ($p) => Gradebook::show($mark['parts'][$p] ?? null).(! $most && isset($mark['split'][$p]) ? ' / '.Local::digits($mark['split'][$p]) : '');

            return ['name' => $s->t('name'), 'cells' => [...array_map($part, $result->parts), Gradebook::show($mark['total']), ...$grades ? [Results::grade($mark['total'])] : []], 'bad' => $rules->on && $mark['total'] < $rules->pass, 'wait' => null];
        };
        $came = $d['came'][$row->student->id] ?? null;

        return [
            'college' => app(Site::class)->get('name'), 'title' => __('Result sheet'), 'under' => __('In-course marks'), 'file' => "Result sheet, {$row->student->name}, {$row->student->code}",
            'facts' => collect([__('Name') => $row->student->name, __('Roll') => Local::digits($row->student->code), __('Batch') => $d['batch']->label(), __('Printed on') => Local::date(today())])->map(fn ($text, $name) => ['name' => $name, 'text' => $text])->values(),
            'parts' => count($result->parts), // of the head, before the total
            'head' => [...array_map(fn ($p) => ['name' => Gradebook::names()[$p], 'most' => $most ? Local::digits($most[$p] ?? '–') : null], $result->parts), ['name' => __('Total'), 'most' => Local::digits(100)], ...$grades ? [['name' => __('Grade'), 'most' => null]] : []],
            'rows' => [...static::list($rules->optional ? $result->subjects->filter(fn ($s) => isset($row->marks[$s->id])) : $result->subjects, $line), ...$options['waiting'] ? static::list($result->waiting, fn ($s) => $wait($s, __('Not published yet'))) : []],
            'sums' => [['name' => __('Average'), 'text' => Gradebook::show($row->average), 'bad' => false], ...$grades ? [['name' => __('Grade'), 'text' => $row->grade ?? '–', 'bad' => false]] : [],
                ...$options['attendance'] ? [['name' => __('Attendance'), 'text' => $came ? Local::digits($came->percent).'%' : '–', 'bad' => false]] : [],
                ...$rules->on ? [['name' => __('Result'), 'text' => $row->passed === null ? '–' : ($row->passed ? __('Passed') : __('Not passed')), 'bad' => $row->passed === false]] : []],
            'notes' => array_values(array_filter([
                $grades ? __('Grades').': '.collect($rules->marks)->map(fn ($mark, $grade) => $grade.' '.Local::digits($mark))->join(', ').', F < '.Local::digits($rules->pass).'.' : null,
                $rules->on ? __('Pass mark: :n', ['n' => Local::digits($rules->pass)]) : null,
                __('This sheet shows the in-course marks published by the college.'),
            ])),
            'signs' => array_values(array_map(Results::sign(...), array_filter($options['signs'] ?? []))),
        ];
    }

    protected static function pageQuestions(array $d): array
    {
        return static::pages($d['questions'], static::question(...)) + ['subjects' => static::names($d['subjects']), 'common' => $d['faqs']];
    }

    protected static function pageFaqs(array $d): array
    {
        return ['groups' => $d['faqs']->groupBy('subject_id')->map(fn ($some) => ['title' => $some[0]->subject?->t('name') ?? __('About everything'), 'rows' => static::list($some, fn ($f) => ['id' => $f->id, 'title' => $f->t('title'), 'text' => $f->t('body')])])->values()->all()];
    }

    protected static function pageQuestion(array $d): array
    {
        $q = $d['question'];

        return ['question' => static::question($q, true), 'can_delete' => $q->student_id === Learn::me()->id && $q->answers->isEmpty()];
    }

    protected static function pageAsk(array $d): array
    {
        return ['subjects' => static::names($d['subjects']), 'subject' => $d['subject'] ?: null, 'lesson' => $d['lesson'] ? ['id' => $d['lesson']->id, 'name' => $d['lesson']->t('title')] : null, 'anonymous' => Learn::anonymous()];
    }

    protected static function pageNotice(array $d): array
    {
        $post = $d['post'];

        return ['title' => $post->title, 'sub' => app(Site::class)->get('name').'. '.Post::at($post->told_at), 'body' => $post->body, 'file' => $post->file ? static::file($post->file, route('learn.notice.file', $post->id), true) : null];
    }

    protected static function pageNotices(array $d): array
    {
        return static::pages($d['notices'], static::news(...));
    }

    protected static function news(Notice $n): array
    {
        // "to" for the pages the app does not know by their name.
        $to = match ($n->data['go'][0]) {
            'notice' => ['to' => 'learn/notices/'.$n->data['go'][1]],
            'call' => ['to' => 'learn/attendance/'.$n->data['go'][1].'/'.$n->data['go'][2]],
            'routine' => isset($n->data['go']['from']) ? ['to' => 'learn/routine?from='.$n->data['go']['from']] : [],
            'held' => ['to' => 'learn/held/'.$n->data['go'][1]],
            'teaching', 'questions', 'online' => ['to' => 'learn/'.$n->data['go'][0]],
            default => [],
        };

        return $to + ['icon' => $n->icon(), 'new' => ! $n->read_at] + static::row([$n->data['go'][0], $n->data['go'][1] ?? null], $n->words(), Local::shortDate($n->created_at).', '.Local::digits($n->created_at->format('g:i A')));
    }

    protected static function pageAttendance(array $d): array
    {
        $all = $d['sums']->sum('all');
        $here = $all ? (int) round(100 * ($all - $d['sums']->sum('absent')) / $all) : null;
        $low = ['n' => Local::digits(RollCall::LOW)];

        return [
            'part' => $here, 'percent' => Local::digits($here), 'low' => $here !== null && $here < RollCall::LOW,
            'words' => $here === null ? __('No roll call yet.') : ($here < RollCall::LOW ? __('Less than :n%. Please try not to miss any more.', $low) : __('Well done, keep it above :n%.', $low)),
            'subjects' => static::list($d['subjects'], function ($s) use ($d) {
                $x = $d['sums'][$s->id];

                return ['name' => $s->t('name'), 'colour' => static::colour($s), 'part' => $x->percent, 'percent' => Local::digits($x->percent), 'low' => $x->percent < RollCall::LOW,
                    'sub' => __('Here in :n of :all classes', ['n' => Local::digits($x->all - $x->absent), 'all' => Local::digits($x->all)]).($x->late ? ', '.trans_choice('late once|late :n times', $x->late, ['n' => Local::digits($x->late)]) : '').($x->leave ? ', '.trans_choice('on leave once|on leave :n times', $x->leave, ['n' => Local::digits($x->leave)]) : '')];
            }),
            'google' => Google::ready(),
            'online' => static::list($d['online'], function (MeetDay $o) {
                $state = $o->call->students->first()->pivot->state;

                return ['to' => "learn/attendance/online/$o->id"] + static::row([], $o->subject->t('name'), Local::shortDate($o->day).', '.MeetDay::about($o->partsOf(Learn::me()->id)), [RollCall::states()[$state], ['p' => 'g', 'l' => 'y', 'a' => 'r'][$state]], $o->subject);
            }),
            'missed' => static::list($d['missed'], fn ($c) => ['name' => $c->subject->t('name'), 'sub' => Local::date($c->day).', '.ClassTime::time($c->starts_at)]),
        ];
    }

    protected static function pageTeaching(array $d): array
    {
        $school = Learn::me()->school;
        $n = $d['taught']->total();

        return static::pages($d['taught'], fn ($one) => static::row(['taught', $one->id], $one->topic, Local::shortDate($one->day).', '.$one->class, $one->observed_at ? [$one->outOf(), 'g'] : [__('Not observed'), ''])) + [
            'school' => $school?->t('name') ?? __('The office has not chosen your school yet.'), 'observer' => $school?->teacher ? __('Observed by :name', ['name' => $school->teacher->t('name')]) : null,
            'count' => Local::digits($n), 'goal' => Local::digits(Taught::goal()), 'part' => (int) min(100, round(100 * $n / max(1, Taught::goal()))),
        ];
    }

    protected static function pageTaught(array $d): array
    {
        return self::taught($d['one']) + ['can_delete' => ! $d['one']->observed_at];
    }

    /** All of a trainee's classes, from which the app makes a PDF. */
    protected static function pagePortfolio(array $d): array
    {
        $who = $d['students'][0];
        $taught = $who->taught;
        $seen = $taught->whereNotNull('observed_at');

        return [
            'college' => app(Site::class)->get('name'), 'title' => __('Practice Teaching portfolio'), 'file' => "Practice Teaching, $who->name, $who->code",
            'facts' => collect([__('Name') => $who->name, __('Roll') => $who->code, __('Batch') => $who->batch?->label(), __('School') => $who->school?->t('name'),
                __('Classes taught') => Local::digits($taught->count()).' / '.Local::digits(Taught::goal()),
                __('Average of :n observations', ['n' => Local::digits($seen->count())]) => $seen->isNotEmpty() ? Local::digits(round($seen->avg('score'), 1)).' / '.Local::digits(Taught::most()) : null,
            ])->filter()->map(fn ($text, $name) => ['name' => $name, 'text' => $text])->values(),
            'classes' => self::list($taught, self::taught(...)),
        ];
    }

    protected static function taught(Taught $one): array
    {
        return [
            'id' => $one->id, 'title' => $one->topic, 'sub' => collect([$one->class, Local::date($one->day), $one->school?->t('name')])->filter()->join(', '), 'plan' => self::plan($one),
            'seen' => $one->observed_at ? ['score' => Local::digits($one->score), 'most' => Local::digits(Taught::most()), 'comment' => $one->comment, 'by' => collect([$one->teacher?->t('name'), Local::date($one->observed_at)])->filter()->join(', '),
                'lines' => array_map(fn ($line, $i) => ['name' => $line, 'got' => Local::digits($one->points[$i] ?? 0), 'most' => Local::digits(Taught::MOST), 'part' => (int) (100 * ($one->points[$i] ?? 0) / Taught::MOST)], Taught::lines(), array_keys(Taught::lines()))] : null,
        ];
    }

    /** The parts of the plan that are written. */
    protected static function plan(Taught $one): Collection
    {
        return collect(Taught::plan())->map(fn ($label, $part) => ['title' => $label, 'text' => $one->$part])->filter(fn ($p) => filled($p['text']))->values();
    }

    protected static function pageEditTaught(array $d): array
    {
        $one = $d['one'];

        return ['id' => $one->id, 'topic' => $one->topic, 'class' => $one->class, 'day' => $one->day?->toDateString(), 'fixed' => (bool) $one->observed_at, 'classes' => $d['classes'],
            'plan' => collect(Taught::plan())->map(fn ($label, $part) => ['field' => $part, 'title' => $label, 'text' => $one->$part])->values()];
    }

    // ---- what they are made of

    protected static function list(Collection $of, callable $as): array
    {
        return $of->map(fn ($one) => $as($one))->values()->all();
    }

    protected static function pages(LengthAwarePaginator $of, callable $as): array
    {
        return ['rows' => static::list($of->getCollection(), $as), 'next' => $of->hasMorePages() ? $of->currentPage() + 1 : null];
    }

    /** @param  array{0: string, 1: int|null}  $go */
    protected static function row(array $go, ?string $title, string $sub, array $tag = [null, ''], ?Subject $of = null): array
    {
        return ['go' => array_values($go), 'title' => (string) $title, 'sub' => $sub, 'tag' => $tag[0], 'tone' => $tag[1], 'colour' => $of ? static::colour($of) : null];
    }

    protected static function task(Task $t): array
    {
        $paper = $t->mine();

        return ['late' => (! $paper || $paper->state === 'back') && $t->lateBy() > 0] + static::row(['task', $t->id], $t->t('title'), $t->about(), $t->tag(), $t->subject);
    }

    protected static function quiz(Quiz $z): array
    {
        return static::row(['quiz', $z->id], $z->t('title'), $z->subject->t('name').', '.$z->about(), $z->tag(), $z->subject);
    }

    protected static function material(Material $m, bool $of = true): array
    {
        [$badge, , $kind] = Material::KINDS[$m->kind];

        return ['kind' => $m->kind, 'badge' => $badge] + static::row(['material', $m->id], $m->t('title'), collect([$of ? $m->subject->t('name') : null, __($kind), $m->about()])->filter()->join(', '), of: $m->subject);
    }

    protected static function lesson(Lesson $l, array $finished, bool $here): array
    {
        return ['id' => $l->id, 'title' => $l->t('title'), 'sub' => $l->about(), 'kind' => $l->kind, 'done' => in_array($l->id, $finished), 'here' => $here,
            'hidden' => ! $l->is_published, 'opens' => $l->isOpen() || ! $l->opens_on ? null : __('Opens on :day', ['day' => Local::shortDate($l->opens_on)])];
    }

    /** @param  Collection<int, object>  $done  as Subject::progress() gives it */
    protected static function subject(Subject $s, ?Collection $done): array
    {
        $by = $s->taughtBy();

        return ['id' => $s->id, 'name' => $s->t('name'), 'by' => $by === '' ? null : $by, 'lessons' => $s->lessons_count === null ? null : $s->countLessons(), 'colour' => static::colour($s),
            'part' => $done[$s->id]->share, 'done' => __(':n% done', ['n' => Local::digits($done[$s->id]->share)]), 'parts' => $done[$s->id]->parts];
    }

    protected static function classes(Collection $classes, string $date, ?Collection $came = null): array
    {
        return static::list($classes, function (ClassTime $c) use ($date, $came) {
            $at = $c->stands($date);
            $state = $came[$c->id] ?? null;

            return ['title' => $c->subject->t('name'), 'colour' => static::colour($c->subject), 'from' => ClassTime::time($c->starts_at), 'to' => ClassTime::time($c->ends_at),
                'sub' => collect([$c->cameFrom(), $c->takenBy(), $c->place(), $c->off?->why, $at->in])->filter()->join(', '), 'off' => (bool) $c->off, 'now' => $at->now, 'past' => $at->past, 'join' => $at->join, 'was' => $c->wasAt(),
                ...array_combine(['tag', 'tone'], match (true) {
                    $c->isGone() => [$c->move->to_day ? __('Moved') : __('Waits'), 'y'],
                    (bool) $c->off => [__('Cancelled'), 'r'],
                    $at->now => [__('Now'), 'y'],
                    (bool) $state => [RollCall::names()[$state], $state === 'a' ? 'r' : 'g'],
                    (bool) $c->move => [__('Moved'), 'b'],
                    default => [null, 'g'],
                })];
        });
    }

    protected static function question(Question $q, bool $whole = false): array
    {
        $mine = ! Learn::me()->isTeacher() && $q->student_id === Learn::me()->id;

        return [
            'id' => $q->id, 'body' => $q->body, 'sub' => collect([$q->by(), $q->subject->t('name'), $q->lesson?->t('title'), Local::shortDate($q->created_at)])->filter()->join(', '), 'colour' => static::colour($q->subject),
            'pinned' => $q->is_pinned, 'mine' => $mine, 'same' => (bool) $q->mine_count, 'others' => (int) $q->others_count, 'count' => $q->answers->count(),
            'answers' => static::list($whole ? $q->answers : $q->answers->take(1), fn (Answer $a) => ['id' => $a->id, 'body' => $a->body, 'sub' => $a->by().', '.Local::shortDate($a->created_at), 'best' => $a->is_best, 'voice' => $a->voice_id ? route('learn.answer.voice', $a->id) : null]),
        ];
    }

    protected static function answers(Attempt $a, Collection $again): array
    {
        return array_map(function ($q, $i) use ($a, $again) {
            $mine = $a->answers[$i] ?? null;
            $lesson = $again[$q['id']] ?? null;

            return ['body' => $q['body'], 'mine' => $mine === null ? null : $q['options'][$mine], 'right' => $q['options'][$q['right']], 'ok' => $mine === $q['right'], 'why' => $q['why'], 'lesson' => $lesson ? ['id' => $lesson->id, 'name' => $lesson->t('title')] : null];
        }, $a->sheet, array_keys($a->sheet));
    }

    protected static function file(File $f, string $url, bool $keep): array
    {
        return ['url' => $url, 'name' => "$f->name.$f->ext", 'kind' => match (true) {
            $f->isPicture() => 'picture', $f->isSound() => 'audio', $f->ext === 'pdf' => 'pdf', default => 'other'
        }, 'size' => Local::size($f->size), 'keep' => $keep];
    }

    protected static function names(Collection $subjects): array
    {
        return static::list($subjects, fn ($s) => ['id' => $s->id, 'name' => $s->t('name')]);
    }

    protected static function colour(Subject $s): int
    {
        return (int) substr($s->colour(), 1);
    }

    protected static function fee(): ?array
    {
        $me = Learn::me();
        $act = $me->feeAct();

        return $act === 'none' ? null : ['act' => $act, 'title' => __(':amount is :days days overdue', ['amount' => Local::money($me->overdue), 'days' => Local::digits($me->lateDays())]), 'text' => match ($act) {
            'remind' => __('Your classes stay open. Please pay when you can.'), 'lock' => __('The LMS is closed until it is paid.'), default => __('Some parts are closed until it is paid.')
        }];
    }
}

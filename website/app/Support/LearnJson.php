<?php

namespace App\Support;

use App\Http\Controllers\Learn\WorkController;
use App\Models\Learn\Answer;
use App\Models\Learn\Attempt;
use App\Models\Learn\ClassTime;
use App\Models\Learn\File;
use App\Models\Learn\Lesson;
use App\Models\Learn\Material;
use App\Models\Learn\Notice;
use App\Models\Learn\Question;
use App\Models\Learn\Quiz;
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
 * The trainee's pages as data, for the MY ITTC app, which draws them itself. The addresses, the controllers and so
 * the rules are the pages' own: asked for with "Accept: application/json", a page answers with what it would show.
 *
 * Words, numbers and days come ready in the page's language. A "row" is a line of a list: {go, title, sub, tag, tone}.
 * "go" is [page, id], as in the notices. A tone is g, y, r, b or nothing; a colour is 0 to 4, the subject's own.
 */
class LearnJson
{
    /** Called for every page of the LMS before it is drawn. */
    public static function instead(View $view): void
    {
        $me = Learn::me();
        $page = substr($view->name(), strlen('learn.'));
        if (! $me || $me->isTeacher() || ! request()->expectsJson() || ! method_exists(self::class, $as = 'page'.str_replace('-', '', ucwords($page, '-')))) {
            return;
        }
        $data = self::$as($view->getData()) + ['page' => $page, 'csrf' => csrf_token(), 'unread' => (int) view()->shared('unread'), 'fee' => self::fee()];
        throw new HttpResponseException(self::say($data));
    }

    /** What a form answers with: the words to show, and the page it leads to. */
    public static function done(Request $request, RedirectResponse $to): JsonResponse
    {
        $path = preg_replace('~^/(?:bn/)?~', '', substr($to->getTargetUrl(), strlen(url()->to('/'))));

        return self::say(['ok' => $request->session()->pull('ok'), 'notice' => $request->session()->pull('notice'), 'to' => $path]);
    }

    private static function say(array $data): JsonResponse
    {
        return response()->json($data, options: JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)->header('Cache-Control', 'no-store, private');
    }

    // ---- the pages

    private static function pageToday(array $d): array
    {
        $me = Learn::me();
        if ($me->feeAct() === 'lock') {
            return self::pageClosed(['title' => __('Closed until the fee is paid')]);
        }
        $next = $d['next'];

        return [
            'name' => $me->called(),
            'week' => array_map(fn ($day) => ['day' => $day[0]->toDateString(), 'did' => $day[1]], $d['week']),
            'next' => $next ? ['go' => ['lesson', $next->id], 'title' => $next->t('title'), 'sub' => $next->about(), 'subject' => self::subject($next->chapter->subject, $d['done'])] : null,
            'lessons_shut' => $me->shut('lesson'),
            'tasks' => ['count' => $d['tasks']->count(), 'rows' => self::list($d['tasks']->take(5), self::task(...))],
            'quizzes' => ['count' => $d['quizzes']->count(), 'rows' => self::list($d['quizzes']->take(3), self::quiz(...))],
            'classes' => self::classes($d['classes'], today()->toDateString(), $d['came']),
            'subjects' => self::list($d['subjects'], fn ($s) => self::subject($s, $d['done'])),
            'materials' => $me->shut('lesson') ? [] : self::list($d['materials'], self::material(...)),
        ];
    }

    private static function pageClosed(array $d): array
    {
        $phone = app(Site::class)->get('phone');

        return ['shut' => true, 'title' => $d['title'], 'text' => __(':amount is overdue. It opens by itself about a minute after you pay.', ['amount' => Local::money(Learn::me()->overdue)]),
            'phone' => $phone ? ['text' => $phone, 'dial' => '+'.Site::dial($phone)] : null];
    }

    private static function pageRoutine(array $d): array
    {
        return [
            'title' => __(':from to :to', ['from' => Local::shortDate($d['from']), 'to' => Local::shortDate($d['from']->addDays(6))]),
            'before' => $d['from']->subWeek()->toDateString(), 'after' => $d['from']->addWeek()->toDateString(),
            'days' => $d['days']->filter->isNotEmpty()->map(fn ($classes, $date) => ['title' => Learn::day($day = CarbonImmutable::parse($date)), 'sub' => Local::shortDate($day), 'today' => $day->isToday(), 'classes' => self::classes($classes, $date)])->values(),
        ];
    }

    private static function pageSubjects(array $d): array
    {
        return ['batch' => Learn::me()->batch?->label(), 'subjects' => self::list($d['subjects'], fn ($s) => self::subject($s, $d['done']))];
    }

    /** One of its four tabs. */
    private static function pageSubject(array $d): array
    {
        $isNew = fn (Lesson $l) => $l->isOpen() && ! in_array($l->id, $d['finished']);
        $next = $d['chapters']->flatMap->lessons->first($isNew);

        return ['subject' => self::subject($d['subject'], collect([$d['subject']->id => $d['done']])), 'tab' => $d['tab']] + match ($d['tab']) {
            'materials' => ['rows' => self::list($d['materials'], fn ($m) => self::material($m, false))],
            'work' => ['rows' => self::list($d['tasks'], self::task(...))],
            'questions' => ['questions' => self::list($d['questions'], self::question(...))],
            default => ['chapters' => self::list($d['chapters'], fn ($c) => [
                'title' => $c->t('title'), 'here' => (bool) $next && $c->lessons->contains($next), 'done' => $c->lessons->whereIn('id', $d['finished'])->count(),
                'lessons' => self::list($c->lessons, fn ($l) => self::lesson($l, $d['finished'], $l->is($next))),
            ])],
        };
    }

    private static function pageLesson(array $d): array
    {
        $l = $d['lesson'];

        return [
            'id' => $l->id, 'title' => $l->t('title'), 'sub' => $l->chapter->t('title').', '.$l->about(), 'subject' => ['id' => $d['subject']->id, 'name' => $d['subject']->t('name'), 'colour' => self::colour($d['subject'])],
            'video' => $l->kind === 'video' ? Video::id($l->link) : null, 'file' => $l->kind === 'file' && $l->file ? self::file($l->file, route('learn.lesson.file', $l->id), true) : null,
            'body' => $l->body, 'done' => $d['mine']->done_at !== null, 'note' => $d['mine']->note,
            'next' => $d['next'] ? ['go' => ['lesson', $d['next']->id], 'title' => $d['next']->t('title')] : null,
            'chapter' => self::list($d['chapter'], fn ($one) => self::lesson($one, $d['finished'], $one->is($l))),
            'materials' => self::list($d['materials'], fn ($m) => self::material($m, false)), 'questions' => self::list($d['questions'], self::question(...)),
        ];
    }

    private static function pageMaterials(array $d): array
    {
        return self::pages($d['found'], fn ($m) => self::material($m) + ['starred' => $d['starred']->contains($m->id)])
            + ['kinds' => [['', __('All')], ...array_map(fn ($k, $of) => [$k, __($of[2])], array_keys(Material::KINDS), Material::KINDS), ['saved', __('Saved')]]];
    }

    private static function pageMaterial(array $d): array
    {
        $m = $d['material'];
        $may = $m->is_downloadable;
        $whole = $m->source ?? $m->file;

        return self::material($m) + [
            'id' => $m->id, 'starred' => (bool) $d['mine']->is_starred, 'body' => $m->kind === 'note' ? $m->body : null, 'link' => $m->kind === 'link' ? $m->link : null,
            'file' => $m->file ? self::file($m->file, route('learn.material.file', $m->id), $may) : null,
            'download' => $may && $whole ? self::file($whole, route('learn.material.file', [$m->id, 'download' => 1]), true) : null,
            'wait' => $m->file || in_array($m->kind, ['note', 'link']) ? null : ($may ? __('This file cannot be read here. Please download it and open it with its own app.') : __('This file cannot be read here yet. The college will add its PDF.')),
        ];
    }

    private static function pageWork(array $d): array
    {
        return ['waiting' => self::list($d['waiting'], self::task(...))] + self::pages($d['rest'], self::task(...));
    }

    private static function pageTask(array $d): array
    {
        [$t, $mine] = [$d['task'], $d['mine']];
        $takes = $t->takes($mine);
        $shown = (bool) $mine?->isShown();
        $shut = Learn::me()->shut('submit');

        return [
            'id' => $t->id, 'title' => $t->t('title'), 'sub' => $t->subject->t('name').'. '.__('Last day :day', ['day' => Local::date($t->due_on)]), 'colour' => self::colour($t->subject),
            'body' => $t->body, 'file' => $t->file ? self::file($t->file, route('learn.task.file', $t->id), true) : null,
            'rubric' => array_map(fn ($line, $i) => ['name' => $line[0], 'most' => Local::digits($line[1]), 'got' => $shown && $mine->state === 'done' ? Local::digits($mine->marks[$i] ?? 0) : null, 'part' => (int) (100 * ($shown ? $mine->marks[$i] ?? 0 : 0) / max(1, $line[1]))], $t->rubric, array_keys($t->rubric)),
            'points' => Local::digits($t->points()),
            // none, sent, back, done, or hidden: marked, but not to be seen until the fee is paid
            'state' => match (true) {
                ! $mine => 'none', $mine->state === 'back' => 'back', $mine->state !== 'done' => 'sent', $shown => 'done', default => 'hidden'
            },
            'sent' => $mine ? ['at' => $mine->sentAt(), 'number' => $mine->number(), 'pages' => self::list($mine->files, fn ($f) => ['id' => $f->id] + self::file($f, route('learn.paper.page', [$mine->id, $f->id]), true))] : null,
            'submit' => ['open' => $takes && ! $shut, 'shut' => $takes && $shut, 'mb' => $d['cap'], 'most' => WorkController::PAGES,
                'late' => ! $mine && $t->lateBy() && $takes ? (Learn::late() === 'cut' ? __('The last day is over. :n% is cut for each day.', ['n' => Local::digits(Learn::CUT)]) : __('The last day is over, but it is still taken.')) : null],
            'result' => $shown ? [
                'score' => $mine->state === 'done' ? Local::digits($mine->score) : null, 'cut' => $mine->cut ? __(':late, so :n% is cut.', ['late' => $mine->late() ?? __('Late'), 'n' => Local::digits($mine->cut)]) : null,
                'comment' => $mine->comment, 'voice' => $mine->voice_id ? route('learn.paper.voice', $mine->id).'?v='.$mine->voice_id : null,
                'pins' => $mine->pins ?? [], // [{f: file, p: page of a PDF, x, y: 0 to 1, k: ok, no or c, t: words}]
            ] : null,
        ];
    }

    private static function pageQuizzes(array $d): array
    {
        return ['open' => self::list($d['open'], self::quiz(...)), 'practice' => self::list($d['practice'], fn ($s) => ['id' => $s->id, 'name' => $s->t('name'), 'colour' => self::colour($s), 'sub' => trans_choice(':n question|:n questions', $s->bank_count, ['n' => Local::digits($s->bank_count)])])]
            + self::pages($d['rest'], self::quiz(...));
    }

    /** Before it. */
    private static function pageQuiz(array $d): array
    {
        $z = $d['quiz'];
        $rules = [
            $z->minutes ? __('The time runs from when you press Start, also if you close the page.') : null, __('Your answers are saved as you choose them.'), __('You can take it once.'),
            $z->tells_now ? __('You see the right answers when you finish.') : __('You see the right answers once the quiz has closed.'), $z->counts ? __('It counts towards the in-course total.') : null,
        ];

        return ['id' => $z->id, 'title' => $z->t('title'), 'sub' => $z->subject->t('name').', '.$z->about(), 'open' => $z->isOpen(),
            'rules' => $z->isOpen() ? array_values(array_filter($rules)) : [$z->opens_at->isFuture() ? __('It is not open yet.') : __('It has closed, and you did not take it.')]];
    }

    /** During it. Which option is right is not said. */
    private static function pageAnswer(array $d): array
    {
        $a = $d['attempt'];

        return ['attempt' => $a->id, 'title' => $d['title'], 'left' => $d['left'], 'questions' => array_map(fn ($q, $i) => ['body' => $q['body'], 'options' => $q['options'], 'mine' => $a->answers[$i] ?? null], $a->sheet, array_keys($a->sheet))];
    }

    /** After it. */
    private static function pageResult(array $d): array
    {
        $a = $d['attempt'];
        $part = (int) round(100 * $a->score / max(1, $a->out_of));

        return [
            'title' => $d['title'], 'score' => Local::digits($a->score), 'of' => Local::digits($a->out_of), 'part' => $part, 'practice' => $a->quiz_id ? null : $a->subject_id,
            'words' => $part >= 80 ? __('Very well done') : ($part >= 50 ? __('Good. A little more practice') : __('Read the lessons again, and it will be better')),
            'later' => $a->tells() ? null : __('The right answers show here once the quiz has closed: :at.', ['at' => Quiz::at($a->quiz->closes_at)]),
            'answers' => $a->tells() ? self::answers($a, $d['again']) : [],
        ];
    }

    private static function pageMarks(array $d): array
    {
        $counts = fn ($counts) => $counts ? __('counts towards the total') : __('practice only');

        return [
            'grades' => self::list($d['grades'], fn ($g) => ['subject' => $g->subject->t('name'), 'colour' => self::colour($g->subject), 'total' => Gradebook::show($g->published['total']), 'part' => (int) round($g->published['total']), 'on' => __('Published :day', ['day' => Local::date($g->published_at)]),
                'parts' => array_map(fn ($part, $most) => ['name' => Gradebook::names()[$part] ?? $part, 'got' => Gradebook::show($g->published['parts'][$part]), 'most' => Local::digits($most), 'part' => (int) min(100, 100 * ($g->published['parts'][$part] ?? 0) / max(1, $most))], array_keys($g->published['split']), $g->published['split'])]),
            'tasks' => self::list($d['papers'], fn ($p) => self::row(['task', $p->task_id], $p->task->t('title'), $p->task->subject->t('name').', '.$counts($p->task->counts), [$p->outOf(), 'g'], $p->task->subject)),
            'quizzes' => self::list($d['attempts'], fn ($a) => self::row(['quiz', $a->quiz_id], $a->quiz->t('title'), $a->quiz->subject->t('name').', '.$counts($a->quiz->counts), [$a->outOf(), 'g'], $a->quiz->subject)),
        ];
    }

    private static function pageQuestions(array $d): array
    {
        return self::pages($d['questions'], self::question(...)) + ['subjects' => self::names($d['subjects'])];
    }

    private static function pageQuestion(array $d): array
    {
        $q = $d['question'];

        return ['question' => self::question($q, true), 'can_delete' => $q->student_id === Learn::me()->id && $q->answers->isEmpty()];
    }

    private static function pageAsk(array $d): array
    {
        return ['subjects' => self::names($d['subjects']), 'subject' => $d['subject'] ?: null, 'lesson' => $d['lesson'] ? ['id' => $d['lesson']->id, 'name' => $d['lesson']->t('title')] : null, 'anonymous' => Learn::anonymous()];
    }

    private static function pageNotices(array $d): array
    {
        return self::pages($d['notices'], fn (Notice $n) => ['icon' => $n->icon(), 'new' => ! $n->read_at] + self::row($n->data['go'] + [null, null], $n->words(), Local::shortDate($n->created_at).', '.Local::digits($n->created_at->format('g:i A'))));
    }

    private static function pageAttendance(array $d): array
    {
        $all = $d['sums']->sum('all');
        $here = $all ? (int) round(100 * ($all - $d['sums']->sum('absent')) / $all) : null;
        $low = ['n' => Local::digits(RollCall::LOW)];

        return [
            'part' => $here, 'percent' => Local::digits($here), 'low' => $here !== null && $here < RollCall::LOW,
            'words' => $here === null ? __('No roll call yet.') : ($here < RollCall::LOW ? __('Less than :n%. Please try not to miss any more.', $low) : __('Well done, keep it above :n%.', $low)),
            'subjects' => self::list($d['subjects'], function ($s) use ($d) {
                $x = $d['sums'][$s->id];

                return ['name' => $s->t('name'), 'colour' => self::colour($s), 'part' => $x->percent, 'percent' => Local::digits($x->percent), 'low' => $x->percent < RollCall::LOW,
                    'sub' => __('Here in :n of :all classes', ['n' => Local::digits($x->all - $x->absent), 'all' => Local::digits($x->all)]).($x->late ? ', '.trans_choice('late once|late :n times', $x->late, ['n' => Local::digits($x->late)]) : '')];
            }),
            'missed' => self::list($d['missed'], fn ($c) => ['name' => $c->subject->t('name'), 'sub' => Local::date($c->day).', '.ClassTime::time($c->starts_at)]),
        ];
    }

    private static function pageTeaching(array $d): array
    {
        $school = Learn::me()->school;
        $n = $d['taught']->total();

        return self::pages($d['taught'], fn ($one) => self::row(['taught', $one->id], $one->topic, Local::shortDate($one->day).', '.$one->class, $one->observed_at ? [$one->outOf(), 'g'] : [__('Not observed'), ''])) + [
            'school' => $school?->t('name') ?? __('The office has not chosen your school yet.'), 'observer' => $school?->teacher ? __('Observed by :name', ['name' => $school->teacher->t('name')]) : null,
            'count' => Local::digits($n), 'goal' => Local::digits(Taught::goal()), 'part' => (int) min(100, round(100 * $n / max(1, Taught::goal()))),
        ];
    }

    private static function pageTaught(array $d): array
    {
        $one = $d['one'];

        return [
            'id' => $one->id, 'title' => $one->topic, 'sub' => collect([$one->class, Local::date($one->day), $one->school?->t('name')])->filter()->join(', '),
            'plan' => collect(Taught::plan())->map(fn ($label, $part) => ['title' => $label, 'text' => $one->$part])->filter(fn ($p) => filled($p['text']))->values(),
            'can_delete' => ! $one->observed_at,
            'seen' => $one->observed_at ? ['score' => Local::digits($one->score), 'most' => Local::digits(Taught::most()), 'comment' => $one->comment, 'by' => collect([$one->teacher?->t('name'), Local::date($one->observed_at)])->filter()->join(', '),
                'lines' => array_map(fn ($line, $i) => ['name' => $line, 'got' => Local::digits($one->points[$i] ?? 0), 'most' => Local::digits(Taught::MOST), 'part' => (int) (100 * ($one->points[$i] ?? 0) / Taught::MOST)], Taught::lines(), array_keys(Taught::lines()))] : null,
        ];
    }

    private static function pageEditTaught(array $d): array
    {
        $one = $d['one'];

        return ['id' => $one->id, 'topic' => $one->topic, 'class' => $one->class, 'day' => $one->day?->toDateString(), 'fixed' => (bool) $one->observed_at, 'classes' => $d['classes'],
            'plan' => collect(Taught::plan())->map(fn ($label, $part) => ['field' => $part, 'title' => $label, 'text' => $one->$part])->values()];
    }

    // ---- what they are made of

    private static function list(Collection $of, callable $as): array
    {
        return $of->map(fn ($one) => $as($one))->values()->all();
    }

    private static function pages(LengthAwarePaginator $of, callable $as): array
    {
        return ['rows' => self::list($of->getCollection(), $as), 'next' => $of->hasMorePages() ? $of->currentPage() + 1 : null];
    }

    /** @param  array{0: string, 1: int|null}  $go */
    private static function row(array $go, ?string $title, string $sub, array $tag = [null, ''], ?Subject $of = null): array
    {
        return ['go' => array_values($go), 'title' => (string) $title, 'sub' => $sub, 'tag' => $tag[0], 'tone' => $tag[1], 'colour' => $of ? self::colour($of) : null];
    }

    private static function task(Task $t): array
    {
        return self::row(['task', $t->id], $t->t('title'), $t->about(), $t->tag(), $t->subject);
    }

    private static function quiz(Quiz $z): array
    {
        return self::row(['quiz', $z->id], $z->t('title'), $z->subject->t('name').', '.$z->about(), $z->tag(), $z->subject);
    }

    private static function material(Material $m, bool $of = true): array
    {
        [$badge, , $kind] = Material::KINDS[$m->kind];

        return ['kind' => $m->kind, 'badge' => $badge] + self::row(['material', $m->id], $m->t('title'), collect([$of ? $m->subject->t('name') : null, __($kind), $m->about()])->filter()->join(', '), of: $m->subject);
    }

    private static function lesson(Lesson $l, array $finished, bool $here): array
    {
        return ['id' => $l->id, 'title' => $l->t('title'), 'sub' => $l->about(), 'kind' => $l->kind, 'done' => in_array($l->id, $finished), 'here' => $here,
            'opens' => $l->isOpen() ? null : __('Opens on :day', ['day' => Local::shortDate($l->opens_on)])];
    }

    /** @param  Collection<int, object>  $done  as Subject::progress() gives it */
    private static function subject(Subject $s, Collection $done): array
    {
        $by = $s->taughtBy();

        return ['id' => $s->id, 'name' => $s->t('name'), 'by' => $by === '' ? null : $by, 'lessons' => $s->lessons_count === null ? null : $s->countLessons(), 'colour' => self::colour($s),
            'part' => $done[$s->id]->share, 'done' => __(':n% done', ['n' => Local::digits($done[$s->id]->share)]), 'parts' => $done[$s->id]->parts];
    }

    private static function classes(Collection $classes, string $date, ?Collection $came = null): array
    {
        return self::list($classes, function (ClassTime $c) use ($date, $came) {
            $at = $c->stands($date);
            $state = $came[$c->id] ?? null;

            return ['title' => $c->subject->t('name'), 'colour' => self::colour($c->subject), 'from' => ClassTime::time($c->starts_at), 'to' => ClassTime::time($c->ends_at),
                'sub' => collect([$c->takenBy(), $c->place(), $c->off?->why, $at->in])->filter()->join(', '), 'off' => (bool) $c->off, 'now' => $at->now, 'past' => $at->past, 'join' => $at->join,
                'tag' => $c->off ? __('Cancelled') : ($at->now ? __('Now') : ($state ? RollCall::states()[$state] : null)), 'tone' => $c->off || $state === 'a' ? 'r' : ($at->now ? 'y' : 'g')];
        });
    }

    private static function question(Question $q, bool $whole = false): array
    {
        $mine = $q->student_id === Learn::me()->id;

        return [
            'id' => $q->id, 'body' => $q->body, 'sub' => collect([$q->by(), $q->subject->t('name'), $q->lesson?->t('title'), Local::shortDate($q->created_at)])->filter()->join(', '), 'colour' => self::colour($q->subject),
            'pinned' => $q->is_pinned, 'mine' => $mine, 'same' => (bool) $q->mine_count, 'others' => (int) $q->others_count, 'count' => $q->answers->count(),
            'answers' => self::list($whole ? $q->answers : $q->answers->take(1), fn (Answer $a) => ['body' => $a->body, 'sub' => $a->by().', '.Local::shortDate($a->created_at), 'best' => $a->is_best, 'voice' => $a->voice_id ? route('learn.answer.voice', $a->id) : null]),
        ];
    }

    private static function answers(Attempt $a, Collection $again): array
    {
        return array_map(function ($q, $i) use ($a, $again) {
            $mine = $a->answers[$i] ?? null;
            $lesson = $again[$q['id']] ?? null;

            return ['body' => $q['body'], 'mine' => $mine === null ? null : $q['options'][$mine], 'right' => $q['options'][$q['right']], 'ok' => $mine === $q['right'], 'why' => $q['why'], 'lesson' => $lesson ? ['id' => $lesson->id, 'name' => $lesson->t('title')] : null];
        }, $a->sheet, array_keys($a->sheet));
    }

    private static function file(File $f, string $url, bool $keep): array
    {
        return ['url' => $url, 'name' => "$f->name.$f->ext", 'kind' => match (true) {
            $f->isPicture() => 'picture', $f->isSound() => 'audio', $f->ext === 'pdf' => 'pdf', default => 'other'
        }, 'size' => Local::size($f->size), 'keep' => $keep];
    }

    private static function names(Collection $subjects): array
    {
        return self::list($subjects, fn ($s) => ['id' => $s->id, 'name' => $s->t('name')]);
    }

    private static function colour(Subject $s): int
    {
        return (int) substr($s->colour(), 1);
    }

    private static function fee(): ?array
    {
        $me = Learn::me();
        $act = $me->feeAct();

        return $act === 'none' ? null : ['act' => $act, 'title' => __(':amount is :days days overdue', ['amount' => Local::money($me->overdue), 'days' => Local::digits($me->lateDays())]), 'text' => match ($act) {
            'remind' => __('Your classes stay open. Please pay when you can.'), 'lock' => __('The LMS is closed until it is paid.'), default => __('Some parts are closed until it is paid.')
        }];
    }
}

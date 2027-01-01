<?php

namespace App\Support;

use App\Models\Learn\BankQuestion;
use App\Models\Learn\ClassMove;
use App\Models\Learn\ClassTime;
use App\Models\Learn\File;
use App\Models\Learn\Lesson;
use App\Models\Learn\Material;
use App\Models\Learn\MeetDay;
use App\Models\Learn\MeetFind;
use App\Models\Learn\Paper;
use App\Models\Learn\Quiz;
use App\Models\Learn\Recording;
use App\Models\Learn\RollCall;
use App\Models\Learn\Student;
use App\Models\Learn\Subject;
use App\Models\Learn\Task;
use App\Models\Learn\Taught;
use Carbon\CarbonImmutable;
use Illuminate\Support\Collection;
use Illuminate\Support\Str;

/**
 * A teacher's pages as data, for the MY ITTC app. What a trainee's page has too is in LearnJson.
 *
 * A row's "to" is the address it opens, where "go" cannot say it. What is made and changed comes as forms
 * ("fields"), which the app draws as they are: a field more or less on the website needs no new app.
 */
class LearnTeacherJson extends LearnJson
{
    protected static function pageToday(array $d): array
    {
        $roll = $d['rolls']->first();
        $asks = self::asks($d);

        return [
            // "ask" is the first of them, for apps that know only one.
            'name' => Learn::me()->called(), 'ask' => $asks[0] ?? null, 'asks' => $asks, 'google' => Google::ready(),
            'papers' => ['count' => $d['count'], 'rows' => self::list($d['papers'], function (Paper $p) {
                $days = (int) $p->sent_at->startOfDay()->diffInDays(today());

                return self::person($p->student, Local::digits($p->student->code).', '.$p->task->t('title'), [$days ? trans_choice(':n day|:n days', $days, ['n' => Local::digits($days)]) : __('Today'), $days > 3 ? 'r' : ''], "learn/work/paper/$p->id");
            })],
            'asked' => ['count' => $d['asked'], 'questions' => self::list($d['questions'], self::question(...))],
            'rolls' => ['count' => $d['rolls']->count(), 'next' => $roll ? [
                'to' => self::call($roll, today()->toDateString()), 'title' => $roll->subject->t('name'), 'sub' => $roll->batch?->label() ?? __('All who learn the subject'),
                'at' => collect([$roll->isNow() ? __('Now') : ClassTime::time($roll->starts_at), $roll->place()])->filter()->join(', '),
            ] : null],
            'recordings' => self::list($d['missing']->take(4), fn ($c) => self::missing($c, true, true)),
            'classes' => self::classes($d['classes'], today()->toDateString()),
            'ahead' => self::list($d['ahead'], fn ($c) => ['sub' => collect([ClassMove::dayName(CarbonImmutable::parse($c->on)), ($one = self::classes(collect([$c]), $c->on)[0])['sub']])->filter()->join(', ')] + $one),
            'subjects' => self::list($d['subjects'], fn ($s) => self::subject($s, null)),
        ];
    }

    /** What the teacher is asked on the first page: to connect Google, which class it was that was held on another day, and the day of those without one. */
    private static function asks(array $d): array
    {
        return [...$d['ask'] ? [$d['ask']] : [], ...self::list($d['finds'], fn ($f) => self::found($f, MeetFinds::choices($f))), ...self::list($d['later'], fn ($c) => ClassMoves::reminder($c))];
    }

    /** A class held on a day without one. An app that does not know "choices" opens the page "to". */
    private static function found(MeetFind $find, Collection $choices): array
    {
        return ['kind' => 'say', 'tone' => 'y', 'title' => __('You held a class on :day. Which one was it?', ['day' => Learn::day($find->day)]), 'text' => $find->about(), 'press' => __('Say which one'), 'to' => "learn/held/$find->id",
            'choices' => [
                ...self::list($choices, fn ($x) => ['pick' => "{$x->class->id}/$x->day", 'title' => $x->title, 'sub' => $x->sub]),
                ['pick' => 'extra', 'title' => __('An extra class'), 'sub' => __('It is counted too')], ['pick' => 'none', 'title' => __('Not a class'), 'sub' => __('Nothing is counted')],
            ]];
    }

    protected static function pageHeld(array $d): array
    {
        return ['title' => __('Which class was it?'), 'blocks' => [self::found($d['find'], $d['choices'])]];
    }

    protected static function pageMove(array $d): array
    {
        $c = $d['class'];

        return [
            'title' => $c->subject->t('name'), 'sub' => $d['about'], 'send' => "learn/move/$c->id/".$d['day']->toDateString(), 'moved' => $d['move']?->words(),
            'quick' => array_map(fn ($q) => ['title' => $q[0], 'sub' => ClassMove::dayName($q[1]).', '.ClassTime::time(ClassMoves::clock($q[2])), 'day' => $q[1]->toDateString(), 'at' => $q[2]], $d['quick']),
            'days' => array_map(fn ($x) => ['day' => $x->day->toDateString(), 'name' => Local::weekday($x->day), 'n' => Local::digits($x->day->day), 'words' => ClassMove::dayName($x->day), 'note' => $x->note, 'taken' => $x->taken], $d['days']),
            'day' => $d['to']->toDateString(), 'at' => $d['at'], 'none' => $d['none'], 'why' => $d['why'], 'reasons' => array_map(fn ($w) => __($w), ClassMoves::WHY),
            'length' => $d['length'], 'usual' => ['day' => $d['day']->toDateString(), 'at' => $d['usual']], 'busy' => (object) array_map(fn ($of) => array_map(fn ($b) => array_combine(['from', 'to', 'words'], $b), $of), array_filter($d['busy'])),
            'told' => trans_choice(':n trainee is told at once.|:n trainees are told at once.', $d['told'], ['n' => Local::digits($d['told'])]),
        ];
    }

    protected static function pageSubject(array $d): array
    {
        $id = $d['subject']->id;
        $add = match ($d['tab']) {
            'lessons' => $d['adds'] ? ['to' => "learn/subjects/$id/edit-lesson", 'title' => __('Add a lesson')] : null,
            'materials' => $d['adds'] ? ['to' => "learn/subjects/$id/edit-material", 'title' => __('Add a material')] : null,
            'recordings' => $d['adds'] ? ['to' => "learn/subjects/$id/edit-recording", 'title' => __('Add a recording')] : null,
            'work' => ['to' => "learn/work/edit?subject=$id", 'title' => __('New assignment')],
            default => null,
        };

        return ['add' => $add, 'missing' => self::list($d['missing'], fn ($c) => self::missing($c, $d['adds'], false))] + parent::pageSubject(['done' => null] + $d);
    }

    /** A class whose recording is not there yet. */
    private static function missing(ClassTime $c, bool $adds, bool $of): array
    {
        $at = Recording::at($c->on, $c->starts_at);

        return ['title' => $of ? $c->subject->t('name') : $at, 'sub' => collect([$of ? $at : null, $c->batch?->label(), $c->takenBy()])->filter()->join(', '), 'tag' => $adds ? __('Add') : __('Not added yet'), 'tone' => 'y',
            'colour' => self::colour($c->subject), 'to' => $adds ? "learn/subjects/$c->subject_id/edit-recording?class=$c->id&day=$c->on" : null];
    }

    protected static function recording(Recording $r): array
    {
        return ['sub' => collect([$r->when(), $r->batch?->label(), trans_choice(':n trainee opened it|:n trainees opened it', $r->opened, ['n' => Local::digits($r->opened)])])->filter()->join(', ')] + parent::recording($r);
    }

    protected static function pageRecording(array $d): array
    {
        return ['edit' => $d['adds'] ? "learn/subjects/{$d['one']->subject_id}/edit-recording/{$d['one']->id}" : null] + parent::pageRecording($d);
    }

    protected static function pageEditRecording(array $d): array
    {
        [$r, $of] = [$d['one'], $d['subject']];
        $to = "learn/subjects/$of->id/edit-recording".($r->exists ? "/$r->id" : ($r->class_id ? "?class=$r->class_id&day=".$r->day->toDateString() : ''));

        return self::form(__('Class recording'), $to, __('Save'), [
            ...($r->class_id ? [] : [self::batch($d['batches'], $r->batch_id), self::field('date', 'day', __('Day of the class'), $r->day->toDateString(), required: true)]),
            ...self::recordingFields($r),
        ], $r->class_id && ! $r->exists ? ["learn/subjects/$of->id/no-recording?class=$r->class_id&day=".$r->day->toDateString(), __('It was not recorded')] : null, sub: $r->class_id ? collect([$of->t('name'), $r->when(), $r->batch?->label()])->filter()->join(', ') : $of->t('name'))
            + ['ask' => __('Was this class not recorded? Then it is not asked for any more.')];
    }

    protected static function pageEditLink(array $d): array
    {
        $meet = $d['google'] ? [
            self::field('choice', 'how', __('How it is held'), $d['how'], $d['can'] || $d['meet'] ? null : __('For Google Meet connect your Google account first: Account, Google account.'), options: [['meet', $d['meet'] ? __('Google Meet, with the link made here') : __('Google Meet: make the link for me')], ['own', __('With a link of my own, or not online')]]),
            self::field('check', 'auto', __('Fill in the attendance by itself when the class is over'), $d['meet']->is_auto ?? true, __('Free Gmail stops Meet after 1 hour. For a longer class everyone joins again with the same link, and both parts are counted.'), on: ['how', 'meet']),
            self::field('check', 'record', __('Record it by itself and give the recording to the trainees'), $d['meet']->is_recorded ?? false, __('For accounts that may record in Google Meet; free Gmail cannot. What to do once in Google Drive: Account, Google account.'), on: ['how', 'meet']),
        ] : [];

        return self::form(__('Link of the online class'), "learn/routine/{$d['class']->id}/".$d['day']->toDateString(), __('Save'), [
            ...$meet,
            self::field('text', 'link', __('Link'), $d['class']->link, __('From Google Meet, Zoom or another. Empty: the class is not online.'), 2000, on: $meet ? ['how', 'own'] : []),
            ...($d['choices'] ? [self::field('choice', 'for', __('For which days'), $d['for'], options: $d['choices'])] : []),
        ], note: $d['note'], sub: $d['about']);
    }

    protected static function pageEditGuest(array $d): array
    {
        return self::form(__('Who is “:name”?', ['name' => $d['guest']->name ?: __('No name')]), 'learn/attendance/guest/'.$d['guest']->id, __('Save'), [self::field('choice', 'is', __('This is'), $d['is'], options: $d['choices'])], sub: $d['about']);
    }

    /** What the office's form in the app has too. */
    public static function recordingFields(Recording $r): array
    {
        return [
            self::field('text', 'link', __('YouTube or Google Drive link'), $r->link, __('Upload the video to YouTube as Unlisted: only those who have the link see it.'), 500),
            self::field('text', 'about', __('What the class was about'), $r->about, most: 200),
            self::field('area', 'parts', __('Parts of it, if you like'), $r->partsText(), __('On each line the minute and a name, for example 12:30 Kinds of question. Pressed, the video goes there.'), 10000),
            ...($r->isTold() ? [] : [self::field('check', 'tell', __('Tell the trainees'), ! $r->exists)]),
        ];
    }

    protected static function pageLesson(array $d): array
    {
        $id = $d['lesson']->id;
        $of = $d['subject']->id;

        return ['edit' => $d['adds'] ? "learn/subjects/$of/edit-lesson/$id" : null, 'add' => $d['adds'] ? "learn/subjects/$of/edit-material?lesson=$id" : null] + parent::pageLesson($d);
    }

    protected static function pageMaterials(array $d): array
    {
        $page = parent::pageMaterials($d);
        array_pop($page['kinds']); // nothing is starred

        return $page;
    }

    protected static function pageMaterial(array $d): array
    {
        $m = $d['material'];

        return ['edit' => $d['adds'] ? "learn/subjects/$m->subject_id/edit-material/$m->id" : null] + parent::pageMaterial($d);
    }

    protected static function pageQuestion(array $d): array
    {
        return ['can_delete' => true] + parent::pageQuestion($d);
    }

    // ---- assignments

    protected static function pageWork(array $d): array
    {
        return self::pages($d['tasks'], self::task(...));
    }

    protected static function pageTask(array $d): array
    {
        $t = $d['task'];
        $drafts = $d['papers']->where('state', 'draft')->count();

        return [
            'id' => $t->id, 'title' => $t->t('title'), 'sub' => collect([$t->subject->t('name'), $t->batch?->label(), __('Last day :day', ['day' => Local::date($t->due_on)])])->filter()->join(', '), 'colour' => self::colour($t->subject), 'hidden' => ! $t->is_published,
            'body' => $t->body, 'file' => $t->file ? self::file($t->file, route('learn.task.file', $t->id), true) : null, 'points' => Local::digits($t->points()),
            'rubric' => array_map(fn ($line) => ['name' => $line[0], 'most' => Local::digits($line[1])], $t->rubric),
            'ready' => $drafts ? trans_choice(':n mark is ready.|:n marks are ready.', $drafts, ['n' => Local::digits($drafts)]) : null,
            'papers' => self::list($d['papers'], fn (Paper $p) => self::person($p->student, collect([$p->score !== null ? $p->outOf() : null, $p->sentAt(), $p->late(), $p->times > 1 ? __('Done again') : null])->filter()->join(', '), $p->mark(), "learn/work/paper/$p->id")),
            'missing' => self::list($d['missing'], fn ($s) => self::person($s, Local::digits($s->code))),
        ];
    }

    protected static function pagePaper(array $d): array
    {
        [$p, $t] = [$d['paper'], $d['paper']->task];
        $cut = $p->cutNow();

        return [
            'id' => $p->id, 'title' => $p->student->name, 'task' => ['id' => $t->id, 'name' => $t->t('title')], 'colour' => self::colour($t->subject), 'state' => $p->state, 'tag' => $p->mark()[0], 'tone' => $p->mark()[1],
            'sub' => collect([Local::digits($p->student->code), $p->sentAt(), $p->late(), $p->times > 1 ? __('Done again') : null])->filter()->join(', '),
            'left' => $d['left'] ? trans_choice(':n more paper waits|:n more papers wait', $d['left'], ['n' => Local::digits($d['left'])]) : null,
            // Sent back with the marks: new pages that came meanwhile are not marked unseen.
            'sent' => $p->sent_at->timestamp, 'pages' => self::list($p->files, fn ($f) => ['id' => $f->id] + self::file($f, route('learn.paper.page', [$p->id, $f->id]), true)), 'pins' => $p->pins ?? [],
            'rubric' => array_map(fn ($line, $i) => ['name' => $line[0], 'most' => $line[1], 'got' => $p->marks[$i] ?? null], $t->rubric, array_keys($t->rubric)), 'points' => $t->points(),
            'cut' => $cut, 'cut_words' => $cut ? __(':late, so :n% is cut.', ['late' => $p->late(), 'n' => Local::digits($cut)]) : null,
            'comment' => $p->comment, 'voice' => $p->voice_id ? route('learn.paper.voice', $p->id).'?v='.$p->voice_id : null, 'says' => [__('The examples are good.'), __('Please write more clearly.'), __('Name your sources.')],
        ];
    }

    protected static function pageEditTask(array $d): array
    {
        $t = $d['task'];

        return self::form($t->exists ? __('Change the assignment') : __('New assignment'), 'learn/work/edit'.($t->exists ? "/$t->id" : ''), $t->exists ? __('Save') : __('Give to the class'), [
            ...self::titles($t),
            self::field('choice', 'subject_id', __('Subject'), $t->subject_id, options: self::named($d['subjects']), required: true),
            self::batch($d['batches'], $t->batch_id),
            self::field('area', 'body', __('What to do'), $t->body, __('Lines that begin with a dash (-) become a list.'), most: 20000),
            self::field('file', 'file', __('A file to go with it, if any'), help: self::now($t->file), accept: [...File::DOCUMENTS, ...File::PICTURES]),
            self::field('date', 'due_on', __('Last day'), $t->due_on?->toDateString(), required: true),
            self::field('points', 'rubric', __('What the marks are for'), help: __('Leave a line empty to drop it. Once marking has begun this cannot change.'), rows: array_map(fn ($r) => [$r[0], (string) $r[1]], $t->rubric)),
            self::field('check', 'counts', __('Counts towards the in-course total'), $t->counts),
            self::field('check', 'is_published', __('Trainees see it'), $t->is_published),
        ], $t->exists ? ["learn/work/$t->id", __('Delete the assignment')] : null, $d['subjects']->isEmpty() ? __('You have no subject yet. The office gives them.') : null);
    }

    // ---- quizzes and the bank

    protected static function pageQuizzes(array $d): array
    {
        return self::pages($d['quizzes'], self::quiz(...)) + ['subjects' => self::names($d['subjects'])];
    }

    protected static function pageQuiz(array $d): array
    {
        $z = $d['quiz'];

        return [
            'id' => $z->id, 'title' => $z->t('title'), 'sub' => collect([$z->subject->t('name'), $z->batch?->label(), $z->about()])->filter()->join(', '), 'colour' => self::colour($z->subject), 'hidden' => ! $z->is_published,
            'average' => $d['attempts']->isEmpty() ? __('Nobody has taken it yet.') : __('On average :n% right.', ['n' => Local::digits((int) round($d['average'] ?? 0))]), 'part' => (int) round($d['average'] ?? 0),
            'attempts' => self::list($d['attempts'], fn ($a) => self::person($a->student, Local::digits($a->student->code), $a->done_at ? [$a->outOf(), 'g'] : [__('Taking it now'), 'y'])),
            'hard' => self::list($d['hard'], fn ($h) => ['name' => $h['body'], 'part' => $h['percent'], 'got' => __(':n% right', ['n' => Local::digits($h['percent'])])]),
            'missing' => self::list($d['missing'], fn ($s) => self::person($s, Local::digits($s->code))),
        ];
    }

    protected static function pageEditQuiz(array $d): array
    {
        $z = $d['quiz'];
        $of = $d['subject'];
        $open = $d['begun'] ? [] : [
            self::batch($d['batches'], $z->batch_id),
            self::field('number', 'minutes', __('Minutes'), $z->minutes, __('Empty: until it closes.'), most: 300),
            self::field('number', 'draws', __('Questions for each trainee'), $z->draws, __('Empty: all that are chosen. Fewer: each gets others.'), most: 200),
        ];

        return self::form($z->exists ? __('Change the quiz') : __('New quiz'), 'learn/quizzes/edit'.($z->exists ? "/$z->id" : "?subject=$of->id"), $z->exists ? __('Save') : __('Give to the class'), [
            ...self::titles($z),
            self::field('time', 'opens_at', __('Opens'), $z->opens_at->format('Y-m-d\TH:i'), required: true),
            self::field('time', 'closes_at', __('Closes'), $z->closes_at->format('Y-m-d\TH:i'), required: true),
            ...$open,
            self::field('check', 'tells_now', __('Show the right answers as soon as one finishes. Otherwise when the quiz closes.'), $z->tells_now),
            self::field('check', 'counts', __('Counts towards the in-course total'), $z->counts),
            self::field('check', 'is_published', __('Trainees see it'), $z->is_published),
            ...($d['begun'] ? [] : [self::field('pick', 'questions', __('Its questions'), help: $d['groups']->isEmpty() ? __('This subject has no questions in the bank yet.') : null) + [
                'groups' => $d['groups']->map(fn ($all, $name) => ['title' => $name, 'rows' => self::list($all, fn ($q) => ['id' => $q->id, 'name' => $q->body])])->values(), 'picked' => $d['picked']]]),
        ], $z->exists ? ["learn/quizzes/$z->id", __('Delete the quiz')] : null, $d['begun'] ? __('Someone has taken it already, so its questions, minutes and batch stay as they are. When you change when it closes, those who are taking it now get that too.') : null, $of->t('name'));
    }

    protected static function pageBank(array $d): array
    {
        return self::pages($d['questions'], fn (BankQuestion $q) => ['to' => "learn/quizzes/bank/$q->subject_id/$q->id"] + self::row([], Str::limit($q->body, 200),
            collect([$q->options[0], $d['of'] ? null : $q->subject->t('name'), $q->chapter?->t('title'), $q->quizzes_count ? trans_choice(':n quiz|:n quizzes', $q->quizzes_count, ['n' => Local::digits($q->quizzes_count)]) : null])->filter()->join(', '),
            $q->in_practice ? [__('Practice'), 'b'] : [null, ''], $q->subject)) + ['subjects' => self::names($d['subjects']), 'of' => $d['of']?->id];
    }

    /** One question of the bank, or many at once ("many"). */
    protected static function pageEditBank(array $d): array
    {
        [$q, $of] = [$d['question'], $d['subject']];
        $to = "learn/quizzes/bank/$of->id".($q->exists ? "/$q->id" : '');
        $place = [
            ...($of->chapters->isEmpty() ? [] : [self::field('choice', 'chapter_id', __('Chapter'), $q->chapter_id, options: [['', __('None')], ...self::named($of->chapters, 'title')])]),
            self::field('check', 'in_practice', __('Use it for practice too. Trainees then see its answer before a quiz.'), $q->in_practice),
        ];

        return self::form($q->exists ? __('Change the question') : __('Add questions'), $to, $q->exists ? __('Save') : __('Add'), [
            self::field('area', 'body', __('Question'), $q->body, most: 2000, required: true),
            // The right one is the first, as it is kept.
            self::field('answers', 'options', __('Answers. Mark the right one.'), '0', __('Trainees get them in another order each.'), most: BankQuestion::MOST, rows: array_map(fn ($o) => [$o], $q->options)),
            self::field('area', 'why', __('Why it is right, if you like'), $q->why, most: 2000),
            ...$place,
        ], $q->exists ? [$to, __('Delete the question')] : null, sub: $of->t('name')) + ['many' => $q->exists ? null : self::form(__('Paste many at once'), $to, __('Add them all'), [
            self::field('area', 'many', __('The questions'), help: __('An empty line between two questions, each answer on its own line, and a star (*) before the right one. A line that begins with "Why:" says why.'), most: 200000, required: true),
            ...$place,
        ])];
    }

    // ---- lessons and materials

    protected static function pageEditLesson(array $d): array
    {
        [$l, $of] = [$d['lesson'], $d['subject']];

        return self::form($l->exists ? __('Change the lesson') : __('Add a lesson'), "learn/subjects/$of->id/edit-lesson".($l->exists ? "/$l->id" : ''), __('Save'), [
            ...self::titles($l),
            self::field('choice', 'chapter', __('Chapter'), $l->chapter_id ?? $of->chapters->last()?->id, options: [['', __('A new chapter, named below')], ...self::named($of->chapters, 'title')]),
            self::field('text', 'new_chapter', __('New chapter in Bangla'), most: 200, on: ['chapter', '']),
            self::field('text', 'new_chapter_en', __('New chapter in English'), most: 200, on: ['chapter', '']),
            self::field('choice', 'kind', __('What kind'), $l->kind, options: array_map(fn ($key, $name) => [$key, __($name)], array_keys(Lesson::KINDS), Lesson::KINDS)),
            self::field('text', 'link', __('YouTube link'), $l->link, 'https://youtu.be/…', 500, on: ['kind', 'video']),
            self::field('file', 'file', 'PDF', help: self::now($l->file), accept: ['pdf'], on: ['kind', 'file']),
            self::field('number', 'length', __('How many minutes or pages'), $l->length, most: 2000, on: ['kind', 'video', 'file']),
            self::field('area', 'body', __('Text of the lesson, or what to do'), $l->body, __('Lines that begin with a dash (-) become a list.'), 20000),
            self::field('date', 'opens_on', __('Opens on (empty: now)'), $l->opens_on?->format('Y-m-d')),
        ], sub: $of->t('name'));
    }

    protected static function pageEditMaterial(array $d): array
    {
        [$m, $of] = [$d['material'], $d['subject']];
        $what = ['file' => __('A file: PDF, PowerPoint, Word, picture or audio'), 'note' => __('A note written here'), 'link' => __('A link to another site')];

        return self::form($m->exists ? __('Change the material') : __('Add a material'), "learn/subjects/$of->id/edit-material".($m->exists ? "/$m->id" : ''), __('Save'), [
            self::field('choice', 'lesson', __('For which lesson'), $m->lesson_id, options: [['', __('The whole subject')], ...self::named($of->lessons, 'title')]),
            self::field('choice', 'what', __('What kind'), in_array($m->kind, ['note', 'link']) ? $m->kind : 'file', options: array_map(fn ($key, $name) => [$key, $name], array_keys($what), $what)),
            self::field($m->exists ? 'file' : 'files', $m->exists ? 'files[0]' : 'files', __('Choose the files'), help: self::now($m->source ?? $m->file) ?? __('Up to 20 files together, 24 MB in all.'), most: 20, accept: [...File::DOCUMENTS, ...File::PICTURES, ...array_values(array_diff(File::SOUNDS, ['webm']))], on: ['what', 'file']),
            self::field('file', 'pdf', __('PDF copy of a PowerPoint or Word file'), help: $m->source && $m->file ? __('A PDF copy is there.') : __('With it the file can be read on the page. In PowerPoint: File, Save as, PDF.'), accept: ['pdf'], on: ['what', 'file']),
            self::field('text', 'link', __('Link'), $m->link, 'https://', 500, on: ['what', 'link']),
            self::field('area', 'body', __('Note'), $m->body, __('Lines that begin with a dash (-) become a list.'), 60000, on: ['what', 'note']),
            ...self::titles($m),
            self::field('check', 'is_downloadable', __('Trainees may download it'), $m->is_downloadable, on: ['what', 'file']),
        ], sub: $of->t('name'));
    }

    // ---- the roll, the marks, observing

    protected static function pageCall(array $d): array
    {
        [$c, $call] = [$d['class'], $d['call']];

        return [
            'title' => $c->subject->t('name'), 'colour' => self::colour($c->subject), 'sub' => collect([$c->batch?->label(), Local::date($d['day']), ClassTime::time($c->starts_at)])->filter()->join(', '),
            'note' => $d['students']->isEmpty() ? __('Nobody is in it yet.') : ($d['filled'] ? __('Filled in from Google Meet. Change what is not right.') : __('Everyone is marked here. Change those who are not.')).($call ? ' '.__('Saved by :name.', ['name' => $call->who]) : ''),
            'states' => array_map(fn ($key, $name) => [$key, $name], array_keys(RollCall::states()), RollCall::states()),
            'unknown' => self::list($d['unknown'], fn ($g) => ['to' => "learn/attendance/guest/$g->id"] + self::row([], '“'.($g->name ?: __('No name')).'”', MeetDay::about($g->within()), [__('Who is this?'), 'y'])),
            'students' => self::list($d['students'], fn ($s) => ['id' => $s->id, 'state' => $d['was'][$s->id] ?? 'p'] + self::person($s, Local::digits($s->code).($d['leaves']->contains($s->id) ? ', '.__('On leave') : '').($d['held'] ? ', '.MeetDay::about($d['held']->partsOf($s->id)) : ''))),
        ];
    }

    protected static function pageMarks(array $d): array
    {
        $page = ['subjects' => self::names($d['subjects']), 'batches' => self::list($d['batches'], fn ($b) => ['id' => $b->id, 'name' => $b->label()]), 'of' => $d['of']?->id, 'batch' => $d['batch']?->id];
        if (! $d['rows']) {
            return $page + ['rows' => null, 'next' => null];
        }
        $names = Gradebook::names();

        // What is typed, and what is counted from the LMS until something is.
        return $page + ['parts' => array_map(fn ($part, $most) => ['key' => $part, 'name' => $names[$part], 'most' => $most], array_keys($d['split']), $d['split'])] + self::pages($d['rows'], fn ($r) => [
            'id' => $r->student->id, 'typed' => array_map(fn ($part) => (string) ($r->grade?->typed[$part] ?? ''), array_keys($d['split'])), 'counted' => array_map(Gradebook::show(...), array_values($r->auto)), 'total' => Gradebook::show($r->total),
        ] + self::person($r->student, collect([Local::digits($r->student->code), $r->waiting ? __(':n not marked yet', ['n' => Local::digits($r->waiting)]) : null])->filter()->join(', '), $r->changed ? [__('Changed'), 'y'] : ($r->grade?->published ? [__('Published'), 'g'] : [null, ''])));
    }

    protected static function pageTeaching(array $d): array
    {
        return [
            'waiting' => self::list($d['waiting'], fn ($one) => self::person($one->student, "$one->topic, $one->class, ".Local::shortDate($one->day), [__('Observe'), 'y'], "learn/teaching/observe/$one->student_id/$one->id")),
            'trainees' => self::list($d['trainees'], fn ($s) => ['id' => $s->id] + self::person($s, $s->school->t('name').', '.trans_choice(':n class|:n classes', $s->taught_count, ['n' => Local::digits($s->taught_count)]).', '.__(':n observed', ['n' => Local::digits($s->observed_count)]))),
        ];
    }

    protected static function pageTaught(array $d): array
    {
        $one = $d['one'];

        return ['sub' => $one->student->name.', '.($page = parent::pageTaught($d))['sub'], 'observe' => "learn/teaching/observe/$one->student_id/$one->id", 'can_delete' => false] + $page;
    }

    protected static function pageObserve(array $d): array
    {
        [$one, $who] = [$d['one'], $d['student']];

        return [
            'id' => $one->id, 'student' => $who->id, 'title' => $who->name, 'sub' => collect([$one->class, $one->topic, $one->exists ? Local::date($one->day) : null])->filter()->join(', '), 'day' => $one->day->toDateString(),
            'lines' => Taught::lines(), 'most' => Taught::MOST, 'points' => $one->points ?? [], 'comment' => $one->comment, 'plan' => self::plan($one),
        ];
    }

    // ---- what they are made of

    protected static function fee(): ?array
    {
        return null;
    }

    /** A trainee in a list: the first letter of the name in place of a picture. */
    private static function person(Student $s, string $sub, array $tag = [null, ''], ?string $to = null): array
    {
        return ['to' => $to, 'badge' => mb_strtoupper(mb_substr($s->name, 0, 1))] + ['colour' => $s->id % 5] + self::row([], $s->name, $sub, $tag);
    }

    protected static function subject(Subject $s, ?Collection $done): array
    {
        return ['id' => $s->id, 'name' => $s->t('name'), 'by' => null, 'lessons' => $s->lessons_count === null ? null : $s->countLessons(), 'colour' => self::colour($s), 'part' => 100, 'done' => '', 'parts' => [100, 100, 100, 100, 100]];
    }

    protected static function task(Task $t): array
    {
        return self::row(['task', $t->id], $t->t('title'), collect([$t->subject->t('name'), $t->batch?->label(), $t->left(), $t->draft_count ? __(':n to publish', ['n' => Local::digits($t->draft_count)]) : null, $t->is_published ? null : __('Hidden')])->filter()->join(', '),
            $t->new_count ? [__(':n to mark', ['n' => Local::digits($t->new_count)]), 'y'] : [trans_choice(':n paper|:n papers', $t->papers_count, ['n' => Local::digits($t->papers_count)]), ''], $t->subject);
    }

    protected static function quiz(Quiz $z): array
    {
        return self::row(['quiz', $z->id], $z->t('title'), collect([$z->subject->t('name'), $z->batch?->label(), $z->about(), $z->is_published ? null : __('Hidden')])->filter()->join(', '),
            [trans_choice(':n has taken it|:n have taken it', $z->attempts_count, ['n' => Local::digits($z->attempts_count)]), ''], $z->subject);
    }

    protected static function classes(Collection $classes, string $date, ?Collection $came = null): array
    {
        return array_map(fn ($line, $c) => [
            'sub' => collect([$c->cameFrom(), $c->batch?->label(), $c->place(), $c->insteadOf(), $c->off?->why, $c->stands($date)->in])->filter()->join(', '),
            'link' => $c->takesLink($date) ? "learn/routine/$c->id/$date" : null, 'linked' => (bool) $c->link,
            'live' => $c->hasLive($date) ? "learn/routine/$c->id/$date/live" : null,
            'call' => ! $c->off && $date <= today()->toDateString() ? self::call($c, $date) : null,
            'move' => $c->movable ? ['to' => $to = "learn/move/$c->id/".ClassMoves::dayOf($c, $date), 'title' => ClassMoves::verb($c, $date), 'back' => $c->move ? $to : null] : null,
        ] + $line, parent::classes($classes, $date), $classes->values()->all());
    }

    private static function call(ClassTime $c, string $date): string
    {
        return "learn/attendance/$c->id/$date";
    }

    // ---- forms

    /**
     * @param  array<array>  $fields
     * @param  array{0: string, 1: string}|null  $drop  the address and the words of its deletion
     */
    protected static function form(string $title, string $to, string $press, array $fields, ?array $drop = null, ?string $note = null, ?string $sub = null): array
    {
        return ['title' => $title, 'sub' => $sub, 'note' => $note, 'send' => $to, 'press' => $press, 'fields' => $fields, 'drop' => $drop ? ['to' => $drop[0], 'title' => $drop[1]] : null];
    }

    /**
     * "kind": text, area, number, date, time, choice, check, file, files, points (what and how many), answers (the right one is "value") or pick.
     * "on": only while the field named first has one of the values after it.
     */
    public static function field(string $kind, string $name, string $label, string|int|bool|null $value = null, ?string $help = null, ?int $most = null, bool $required = false, array $options = [], array $accept = [], array $on = [], array $rows = []): array
    {
        return array_filter(compact('kind', 'name', 'label', 'help', 'most', 'required', 'options', 'accept', 'on', 'rows')) + ['value' => is_bool($value) ? ($value ? '1' : '') : (string) $value];
    }

    private static function titles(Task|Quiz|Lesson|Material $of): array
    {
        return [self::field('text', 'title', __('Title in Bangla'), $of->title, most: 200), self::field('text', 'title_en', __('Title in English'), $of->title_en, most: 200)];
    }

    private static function batch(Collection $all, ?int $id): array
    {
        return self::field('choice', 'batch_id', __('Batch'), $id, options: [['', __('All who learn the subject')], ...self::list($all, fn ($b) => [(string) $b->id, $b->label()])]);
    }

    private static function named(Collection $all, string $by = 'name'): array
    {
        return self::list($all, fn ($one) => [(string) $one->id, $one->t($by)]);
    }

    private static function now(?File $file): ?string
    {
        return $file ? __('Now: :name. Choose another only to replace it.', ['name' => "$file->name.$file->ext"]) : null;
    }
}

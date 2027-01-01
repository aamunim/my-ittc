<?php

namespace App\Http\Controllers\Staff;

use App\Http\Controllers\Staff\Learn\ContentController;
use App\Http\Controllers\Staff\Learn\NoticeController;
use App\Http\Controllers\Staff\Learn\RecordingController;
use App\Http\Controllers\Staff\Learn\RoutineController;
use App\Http\Controllers\Staff\Learn\SettingController;
use App\Models\Activity;
use App\Models\Learn\Batch;
use App\Models\Learn\ClassMove;
use App\Models\Learn\ClassTime;
use App\Models\Learn\File;
use App\Models\Learn\Holiday;
use App\Models\Learn\Material;
use App\Models\Learn\Post;
use App\Models\Learn\Recording;
use App\Models\Learn\Subject;
use App\Support\Calendar;
use App\Support\ClassMoves;
use App\Support\Google;
use App\Support\Learn;
use App\Support\LearnTeacherJson;
use App\Support\Local;
use App\Support\MeetRoll;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;

/** What the LMS needs from the office day by day, in the app: recordings, class links, holidays, notices and materials. */
class OfficeLearnController extends OfficeController
{
    /** The tiles of the first page. */
    public static function tiles(): array
    {
        return array_map(fn ($t) => ['icon' => $t[0], 'name' => $t[1], 'to' => "staff/app/lms/$t[2]"], [
            ['play', __('Recordings'), 'recordings'], ['link', __('Class link'), 'classes'], ['clock', __('Moved classes'), 'moves'], ['calendar', __('Holidays'), 'holidays'], ['bell', __('To everyone'), 'posts'], ['folder', __('Materials'), 'materials'],
            ...Google::ready() ? [['people', __('Online classes'), 'meet']] : [],
        ]);
    }

    /** Classes whose recording is still to come, for "To do now". */
    public static function todo(): ?array
    {
        $n = Recording::missing(ClassTime::query())->count();

        return $n ? ['icon' => 'play', 'title' => trans_choice(':n recording to add|:n recordings to add', $n, ['n' => Local::digits($n)]), 'sub' => __('Online classes that are over'), 'tag' => Local::digits($n), 'tone' => 'y', 'to' => 'staff/app/lms/recordings'] : null;
    }

    // ---- recordings

    public function recordings(Request $request): JsonResponse
    {
        $all = Recording::newest()->paginate(30);
        $missing = $all->currentPage() === 1 ? Recording::missing(ClassTime::query()) : collect();

        return $this->say('board', [
            'title' => __('Recordings'), 'sub' => __('Classes that are over'), 'add' => ['title' => __('Add another recording'), 'to' => 'staff/app/lms/recordings/new'], 'none' => __('No recordings yet.'),
            'rows' => [
                ...$missing->values()->map(fn (ClassTime $c, $i) => ['id' => -1 - $i, 'icon' => 'play', 'title' => $c->subject->t('name'), 'sub' => collect([Recording::at($c->on, $c->starts_at), $c->batch?->label()])->filter()->join(', '),
                    'tag' => __('Add'), 'tone' => 'y', 'to' => "staff/app/lms/recordings/$c->id/$c->on", 'group' => __('Not added yet')])->all(),
                ...$all->map(fn (Recording $r) => ['id' => $r->id, 'icon' => 'play', 'title' => $r->subject->t('name'), 'sub' => collect([$r->about, $r->when(), trans_choice(':n trainee opened it|:n trainees opened it', $r->opened, ['n' => Local::digits($r->opened)])])->filter()->join(', '),
                    'to' => "staff/app/lms/recordings/$r->id", 'group' => __('Added')])->all(),
            ],
            'next' => $all->hasMorePages() ? $all->currentPage() + 1 : null,
        ]);
    }

    public function recording(): JsonResponse
    {
        return $this->recordingForm(new Recording(['day' => today()]), 'new');
    }

    public function changeRecording(Recording $recording): JsonResponse
    {
        return $this->recordingForm($recording, (string) $recording->id);
    }

    public function recordingOfClass(ClassTime $class, string $day): JsonResponse
    {
        return $this->recordingForm(Recording::for($class, self::falling($class, $day)), "$class->id/$day");
    }

    private function recordingForm(Recording $one, string $to): JsonResponse
    {
        $free = $one->class_id ? [] : [
            self::field('choice', 'subject_id', __('Subject'), $one->subject_id, options: self::subjects()),
            self::field('choice', 'batch_id', __('Batch'), $one->batch_id, options: [['', __('All who learn the subject')], ...Batch::orderBy('course')->orderByDesc('name')->get()->map(fn ($b) => [(string) $b->id, $b->label()])->all()]),
            self::field('date', 'day', __('Day of the class'), $one->day->toDateString(), required: true),
        ];

        return $this->form($one->subject?->t('name') ?? __('New recording'), "recordings/$to", [...$free, ...LearnTeacherJson::recordingFields($one)], sub: $one->class_id ? collect([$one->when(), $one->batch?->label()])->filter()->join(', ') : null,
            drop: $one->exists ? [__('Delete the recording'), "recordings/$one->id"] : ($one->class_id ? [__('It was not recorded'), "recordings/$to"] : null),
            ask: $one->exists ? __('Delete the recording? The video itself stays where it is.') : __('Was this class not recorded? Then it is not asked for any more.'));
    }

    public function saveRecording(Request $request, RecordingController $recordings, ?Recording $recording = null): RedirectResponse
    {
        $recordings->keep($request, $recording ?? new Recording(['day' => today()]));

        return $this->to('recordings', __('Saved.'));
    }

    public function saveRecordingOfClass(Request $request, RecordingController $recordings, ClassTime $class, string $day): RedirectResponse
    {
        $recordings->keep($request, Recording::for($class, self::falling($class, $day)));

        return $this->to('recordings', __('Saved.'));
    }

    public function noRecording(Request $request, RecordingController $recordings, ClassTime $class, string $day): RedirectResponse
    {
        return $this->to('recordings', $recordings->none($request->merge(['class' => $class->id, 'day' => $day])));
    }

    public function deleteRecording(RecordingController $recordings, Recording $recording): RedirectResponse
    {
        return $this->to('recordings', $recordings->delete($recording));
    }

    // ---- the classes of the week that begins today

    public function classes(): JsonResponse
    {
        $rows = ClassTime::days(ClassTime::query(), today(), 7)->flatMap(fn ($classes, $date) => $classes->map(function (ClassTime $c) use ($date) {
            $past = $c->stands($date)->past;
            [$tag, $tone] = match (true) {
                $c->isGone() => [__('Moved'), 'y'], (bool) $c->holiday => [__('Holiday'), ''], (bool) $c->off => [__('Cancelled'), 'r'], $past => [__('Over'), ''],
                (bool) $c->link => [__('Link is set'), 'g'], ! $c->room => [__('No link'), 'y'], default => [null, ''],
            };

            return ['id' => crc32("$c->id $date"), 'icon' => 'calendar', 'title' => $c->subject->t('name'), 'sub' => collect([ClassTime::time($c->starts_at), $c->isGone() ? $c->move->words() : $c->cameFrom(), $c->place(), $c->batch?->label(), $c->takenBy()])->filter()->join(', '),
                'tag' => $tag, 'tone' => $tone, 'to' => $past || $c->holiday || $c->isGone() ? null : "staff/app/lms/classes/$c->id/$date", 'group' => self::day($date)];
        }));

        return $this->say('board', ['title' => __('Classes'), 'sub' => __('Today and the next six days'), 'none' => __('No classes in these days.'), 'rows' => $rows->values()->all()]);
    }

    public function class(ClassTime $class, string $day): JsonResponse
    {
        $at = ClassTime::days(ClassTime::whereKey($class->id), self::falling($class, $day), 1)->first()->first()->starts_at;
        $off = $class->offs()->whereDate('day', $day)->first();
        $own = $class->links()->whereDate('day', $day)->first();

        return $this->form($class->subject->t('name'), "classes/$class->id/$day", [
            self::field('text', 'link', __('Link of the online class'), $own ? $own->link : $class->link, $class->on_day ? null : __('It stays for every week, until it is changed. Empty: the class is not online.'), 500),
            self::field('choice', 'held', __('On this day'), $off ? '0' : '1', options: [['1', __('The class is held')], ['0', __('The class is cancelled')]]),
            self::field('text', 'why', __('Why, if you like'), $off?->why, __('Its trainees and teacher are told.'), 200, on: ['held', '0']),
        ], sub: collect([self::day($day), ClassTime::time($at), $class->batch?->label()])->filter()->join(', '));
    }

    public function saveClass(Request $request, ClassTime $class, string $day): RedirectResponse
    {
        $on = self::falling($class, $day);
        $data = $request->validate(['link' => 'nullable|string|max:500|url:https', 'held' => 'required|boolean', 'why' => 'nullable|string|max:200'], [], ['link' => __('Link of the online class')]);
        $name = $class->subject->t('name');
        $own = $class->links()->whereDate('day', $on)->first();
        if (($data['link'] ?? null) !== ($own ? $own->link : $class->link)) {
            $class->putLink($data['link'] ?? null);
            Activity::log('changed', __('LMS routine: :name', ['name' => $name]));
        }
        $off = $class->offs()->whereDate('day', $on)->exists();
        $held = $request->boolean('held');
        if ($held && $off) {
            RoutineController::hold($class, $on);
        } elseif (! $held) {
            RoutineController::cancel($class, $on, $data['why'] ?? null);
        }
        if ($held === $off) {
            Activity::log($held ? 'brought back' : 'cancelled', __('LMS class: :name, :day', ['name' => $name, 'day' => Local::date($on)]));
        }

        return $this->to('classes', $held ? __('Saved.') : __('The class is cancelled.'));
    }

    // ---- classes moved by their teachers

    public function moves(): JsonResponse
    {
        $month = CarbonImmutable::today()->startOfMonth();
        // Of next month too, as far as they are moved already.
        $moves = ClassMoves::month($month->addMonth())->concat($now = ClassMoves::month($month));
        $rows = $moves->map(fn (ClassMove $m) => ['id' => $m->id, 'icon' => 'clock', 'title' => $m->lesson->subject->t('name'), 'sub' => collect([ClassMove::dayName($m->day).', '.ClassTime::time($m->lesson->starts_at).' → '.$m->newTime(), $m->by, $m->lesson->batch?->label(), $m->why])->filter()->join(', '),
            'tag' => $m->to_day ? __('Moved') : __('Waits'), 'tone' => $m->to_day ? 'b' : 'y', 'to' => "staff/app/lms/moves/$m->id", 'group' => __('Classes')]);
        $counts = ClassMoves::counts($month, $now)->map(fn ($x) => ['id' => -$x->teacher->id, 'icon' => 'people', 'title' => $x->teacher->t('name'), 'sub' => trans_choice(':n class in the routine|:n classes in the routine', $x->classes, ['n' => Local::digits($x->classes)]), 'tag' => __(':n moved', ['n' => Local::digits($x->moved)]), 'tone' => $x->moved ? 'y' : '', 'group' => __('This month by teacher')]);

        return $this->say('board', ['title' => __('Moved classes'), 'sub' => __('The routine stays as it is; only that one class has another time.'), 'none' => __('No class is moved.'), 'rows' => $rows->isEmpty() ? [] : [...$rows->all(), ...$counts->all()]]);
    }

    public function move(ClassMove $move): JsonResponse
    {
        $one = ClassMoves::find($move->class_id, $move->day->toDateString());
        $open = $one && ClassMoves::canMove($one, $move->at()->toDateString());

        return $this->form($move->lesson->subject->t('name'), null, [], sub: ClassMove::dayName($move->day).', '.ClassTime::time($move->lesson->starts_at).' → '.$move->newTime(),
            note: collect([$move->why ?? __('No reason given'), __('Moved by :name, :at', ['name' => $move->who, 'at' => Post::at($move->updated_at)])])->join('. ').($open ? '' : '. '.__('This class has been held already.')),
            drop: $open ? [__('Put it back'), "moves/$move->id"] : null, ask: __('Hold it at its usual time after all? The trainees are told.'));
    }

    public function putBack(ClassMove $move): RedirectResponse
    {
        return ClassMoves::undo($move) ? $this->to('moves', __('As in the routine again. The trainees are told.')) : redirect('staff/app/lms/moves')->with('notice', __('This class has been held already.'));
    }

    // ---- holidays

    public function holidays(): JsonResponse
    {
        $all = Holiday::whereDate('to_day', '>=', today())->orderBy('from_day')->get();

        return $this->say('board', ['title' => __('Holidays'), 'sub' => __('No classes on these days'), 'none' => __('No holidays are written down yet.'), 'add' => ['title' => __('Add a holiday'), 'to' => 'staff/app/lms/holidays/new'],
            'rows' => $all->map(fn (Holiday $h) => ['id' => $h->id, 'icon' => 'calendar', 'title' => $h->t('name'), 'sub' => $h->days(), 'to' => "staff/app/lms/holidays/$h->id", 'tag' => $h->has(today()) ? __('Now') : null, 'tone' => 'g'])->all()]);
    }

    public function newHoliday(): JsonResponse
    {
        return $this->form(__('Add a holiday'), 'holidays/new', [
            self::field('text', 'name_en', __('Name (English)'), most: 150), self::field('text', 'name', __('Name (Bangla)'), most: 150),
            self::field('date', 'from_day', __('Day'), today()->toDateString(), required: true), self::field('date', 'to_day', __('Until (if more than one day)')),
        ], note: __('Trainees and teachers are told when it is within a week. They see the others on their routine page.'));
    }

    public function holiday(Holiday $holiday): JsonResponse
    {
        return $this->form($holiday->t('name'), null, [], sub: $holiday->days(), note: __('No weekly class is held on these days. An extra class of one day still is.'),
            drop: [__('Take it out'), "holidays/$holiday->id"], ask: __(':name: hold the classes after all?', ['name' => $holiday->t('name')]));
    }

    public function saveHoliday(Request $request, RoutineController $routine): RedirectResponse
    {
        $request->request->remove('many');

        return $this->to('holidays', $routine->holiday($request));
    }

    public function deleteHoliday(RoutineController $routine, Holiday $holiday): RedirectResponse
    {
        return $this->to('holidays', $routine->deleteHoliday($holiday));
    }

    // ---- classes on Google Meet

    public function meet(): JsonResponse
    {
        abort_unless(Google::ready(), 404);
        $all = SettingController::online();
        $n = $all['noStudents']->count() + $all['noTeachers']->count();
        $of = fn ($in, $no) => __(':n of :all connected', ['n' => Local::digits($in->count() - $no->count()), 'all' => Local::digits($in->count())]);

        return $this->say('board', ['title' => __('Online classes'), 'sub' => __('Trainees: :a. Teachers: :b', ['a' => $of($all['students'], $all['noStudents']), 'b' => $of($all['teachers'], $all['noTeachers'])]), 'none' => '',
            'add' => $n ? ['title' => __('Remind those who have not connected'), 'to' => 'staff/app/lms/meet/remind'] : null,
            'rows' => [
                ['id' => -1, 'icon' => 'calendar', 'title' => __('Rules of the attendance'), 'sub' => __('Here from :n% of the class, late after :m min', ['n' => Local::digits(MeetRoll::need()), 'm' => Local::digits(MeetRoll::late())]), 'to' => 'staff/app/lms/meet/rules', 'tag' => null, 'tone' => '', 'group' => null],
                ...$all['noTeachers']->map(fn ($t) => ['id' => -1000 - $t->id, 'icon' => 'people', 'title' => $t->t('name'), 'sub' => __('Google is not connected'), 'to' => null, 'tag' => null, 'tone' => '', 'group' => __('Teachers')])->all(),
                ...$all['noStudents']->map(fn ($s) => ['id' => $s->id, 'icon' => 'people', 'title' => $s->name, 'sub' => Local::digits($s->code).', '.__('Google is not connected'), 'to' => null, 'tag' => null, 'tone' => '', 'group' => __('Trainees')])->all(),
            ]]);
    }

    public function meetRules(): JsonResponse
    {
        abort_unless(Google::ready(), 404);

        return $this->form(__('Rules of the attendance'), 'meet/rules', [
            self::field('number', 'meet_need', __('Here: in the class for at least so many per cent'), MeetRoll::need(), required: true),
            self::field('number', 'meet_late', __('Late: joined more than so many minutes after it began'), MeetRoll::late(), required: true),
        ], note: __('For all classes on Google Meet from now on. Attendance that is already filled in does not change.'));
    }

    public function saveMeetRules(Request $request, SettingController $settings): RedirectResponse
    {
        $request->replace($request->only('meet_need', 'meet_late'));

        return $this->to('meet', $settings->save($request));
    }

    public function meetRemind(): JsonResponse
    {
        abort_unless(Google::ready(), 404);

        return $this->form(__('Remind those who have not connected'), 'meet/remind', [], __('Send'), note: __('Everyone who has not connected Google gets a notice in the app and the LMS. It costs nothing.'));
    }

    public function sendMeetRemind(SettingController $settings): RedirectResponse
    {
        return $this->to('meet', $settings->remind());
    }

    // ---- notices of the LMS

    public function posts(): JsonResponse
    {
        Post::sendDue();
        $choices = Post::choices();
        $all = Post::withCount(['readers', 'readers as read_count' => fn ($q) => $q->whereNotNull('read_at')])->latest('id')->paginate(30);

        return $this->say('board', [
            'title' => __('To everyone'), 'sub' => __('Notices shown in the LMS'), 'none' => __('No notices yet.'), 'add' => ['title' => __('Write a notice'), 'to' => 'staff/app/lms/posts/new'],
            'rows' => $all->map(function (Post $p) use ($choices) {
                [$tag, $tone] = ['sent' => [__(':n of :all read it', ['n' => Local::digits($p->read_count), 'all' => Local::digits($p->readers_count)]), 'g'], 'later' => [__('Waits'), 'y'], 'draft' => [__('Draft'), '']][$p->state()];

                return ['id' => $p->id, 'icon' => 'bell', 'title' => $p->title, 'sub' => $p->forWhom($choices).', '.Local::date($p->told_at ?? $p->goes_at ?? $p->created_at), 'tag' => $tag, 'tone' => $tone, 'to' => "staff/app/lms/posts/$p->id"];
            })->all(),
            'next' => $all->hasMorePages() ? $all->currentPage() + 1 : null,
        ]);
    }

    public function newPost(): JsonResponse
    {
        $choices = Post::choices();

        return $this->form(__('Write a notice'), 'posts/new', [
            self::field('choice', 'to', __('Who will see it'), 'all', options: array_map(fn ($key, $name) => [(string) $key, $name], array_keys($choices), $choices)),
            self::field('text', 'title', __('Title'), most: 120), self::field('area', 'body', __('Text'), most: 5000),
            self::field('file', 'file', __('A PDF or picture'), accept: ['pdf', ...File::PICTURES]),
            self::field('check', 'is_pinned', __('Keep it on top of the LMS for a week')),
        ], press: __('Send'));
    }

    /** One that is there. What waits or is a draft is changed in the panel, where more can be chosen. */
    public function post(Post $post): JsonResponse
    {
        $sent = (bool) $post->told_at;
        $notes = [[__('Who will see it'), $post->forWhom(Post::choices())], [__('Text'), $post->body], [__('File'), $post->file ? "{$post->file->name}.{$post->file->ext}" : null]];

        return $this->form($post->title, null, array_values(array_map(fn ($n) => self::field('note', $n[0], $n[0], $n[1]), array_filter($notes, fn ($n) => filled($n[1])))),
            sub: $post->told_at || $post->goes_at ? Post::at($post->told_at ?? $post->goes_at) : __('Draft'), note: $sent ? null : __('It has not gone out. It can be changed in the panel, on a computer.'),
            drop: $sent ? [__('Take it back'), "posts/$post->id"] : [__('Delete'), "posts/$post->id"], ask: $sent ? __('Nobody will see it any more. It stays as a draft.') : __('Delete the notice?'));
    }

    public function savePost(Request $request, NoticeController $notices): RedirectResponse
    {
        $request->merge(['to' => array_filter([$request->input('to')], is_string(...)), 'as' => 'send', 'when' => 'now', 'is_pinned' => $request->boolean('is_pinned')]);

        return $this->to('posts', $notices->save($request));
    }

    public function deletePost(NoticeController $notices, Post $post): RedirectResponse
    {
        return $this->to('posts', $post->told_at ? $notices->takeBack($post) : $notices->delete($post));
    }

    // ---- course materials

    public function materials(): JsonResponse
    {
        $all = Material::with('subject', 'file', 'source')->withCount(['readers as opened' => fn ($q) => $q->where('is_opened', true)])->latest('id')->paginate(30);

        return $this->say('board', [
            'title' => __('Course materials'), 'sub' => trans_choice(':n material|:n materials', $all->total(), ['n' => Local::digits($all->total())]), 'none' => __('No materials yet.'), 'add' => ['title' => __('Add a material'), 'to' => 'staff/app/lms/materials/new'],
            'rows' => $all->map(fn (Material $m) => ['id' => $m->id, 'icon' => 'folder', 'title' => $m->t('title'), 'sub' => collect([$m->subject->t('name'), trans_choice(':n trainee opened it|:n trainees opened it', $m->opened, ['n' => Local::digits($m->opened)])])->join(', '),
                'tag' => $m->is_published ? Material::KINDS[$m->kind][0] : __('Hidden'), 'tone' => '', 'to' => "staff/app/lms/materials/$m->id"])->all(),
            'next' => $all->hasMorePages() ? $all->currentPage() + 1 : null,
        ]);
    }

    public function material(?Material $material = null): JsonResponse
    {
        $titles = fn (string $help = '') => [self::field('text', 'title_en', __('Name (English)'), $material?->title_en, $help ?: null, 200), self::field('text', 'title', __('Name (Bangla)'), $material?->title, most: 200)];
        if (! $material) {
            return $this->form(__('Add a material'), 'materials/new', [
                self::field('choice', 'subject', __('Subject'), options: self::subjects()),
                self::field('choice', 'what', __('What kind'), 'file', options: [['file', __('A file: PDF, PowerPoint, Word, picture or audio')], ['link', __('A link to another site')]]),
                self::field('files', 'files', __('Choose the files'), help: __('Up to 20 files together, 24 MB in all.'), most: 20, accept: [...File::DOCUMENTS, ...File::PICTURES, ...array_values(array_diff(File::SOUNDS, ['webm']))], on: ['what', 'file']),
                self::field('text', 'link', __('Link'), help: 'https://', most: 500, on: ['what', 'link']),
                ...$titles(__('Empty: the name of the file. With several files each gets its own name.')),
                self::field('check', 'is_downloadable', __('Trainees may download it'), true, on: ['what', 'file']),
            ], press: __('Add'));
        }

        return $this->form($material->t('title'), "materials/$material->id", [
            ...$titles(),
            ...($material->kind === 'link' ? [self::field('text', 'link', __('Link'), $material->link, most: 500)] : []),
            self::field('check', 'is_published', __('Trainees can see it'), $material->is_published),
            ...(in_array($material->kind, ['note', 'link']) ? [] : [self::field('check', 'is_downloadable', __('Trainees may download it'), $material->is_downloadable)]),
        ], sub: $material->subject->t('name'), drop: [__('Delete the material'), "materials/$material->id"], ask: __(':title: delete it? The file goes too.', ['title' => $material->t('title')]));
    }

    public function saveMaterial(Request $request, ContentController $content, ?Material $material = null): RedirectResponse
    {
        if ($material) {
            // What the form does not ask for stays as it is.
            $request->merge(['place' => "$material->subject_id:$material->lesson_id", 'what' => in_array($material->kind, ['note', 'link']) ? $material->kind : 'file', 'body' => $material->body, 'link' => $material->kind === 'link' ? $request->input('link') : null]);
        } else {
            $request->merge(['place' => $request->integer('subject').':']);
            $request->integer('subject') ?: $request->request->remove('place');
        }
        $request->merge(['is_downloadable' => $material && in_array($material->kind, ['note', 'link']) ? $material->is_downloadable : $request->boolean('is_downloadable')]);
        $to = $content->storeMaterial($request, $material);
        $material?->update(['is_published' => $request->boolean('is_published')]);

        return $this->to('materials', $to);
    }

    public function deleteMaterial(ContentController $content, Material $material): RedirectResponse
    {
        return $this->to('materials', $content->deleteMaterial($material));
    }

    // ----

    private function form(string $title, ?string $send, array $fields, ?string $press = null, ?string $sub = null, ?string $note = null, ?array $drop = null, ?string $ask = null): JsonResponse
    {
        return $this->say('form', ['title' => $title, 'sub' => $sub, 'note' => $note, 'fields' => $fields, 'send' => $send ? "staff/app/lms/$send" : '', 'press' => $send ? ($press ?? __('Save')) : '',
            'drop' => $drop ? ['title' => $drop[0], 'to' => "staff/app/lms/$drop[1]"] : null, 'ask' => $ask]);
    }

    private static function field(mixed ...$of): array
    {
        return LearnTeacherJson::field(...$of);
    }

    /** @return array<array{string, string}> */
    private static function subjects(): array
    {
        return Subject::orderBy('position')->orderBy('id')->get()->map(fn ($s) => [(string) $s->id, $s->t('name')])->all();
    }

    private static function falling(ClassTime $class, string $day): CarbonImmutable
    {
        $on = Calendar::day($day);
        abort_unless($on && $class->comesOn($on), 404);

        return $on;
    }

    private static function day(string $date): string
    {
        $day = CarbonImmutable::parse($date);

        return ($day->isToday() ? __('Today') : ($day->isTomorrow() ? __('Tomorrow') : Learn::day($day))).', '.Local::shortDate($day);
    }

    /** Back to a list, with the words the panel's own page would show. */
    private function to(string $list, RedirectResponse|string $said): RedirectResponse
    {
        $to = redirect("staff/app/lms/$list");

        return is_string($said) ? $to->with('ok', $said) : $to;
    }
}

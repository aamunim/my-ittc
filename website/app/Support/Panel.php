<?php

namespace App\Support;

use App\Models\Album;
use App\Models\Item;
use App\Models\Link;
use App\Models\Page;
use App\Models\Person;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Collection;
use Illuminate\View\View;

/** What the Staff only panel is made of: the kinds of records and the menu. */
class Panel
{
    public const PHONE = 'regex:/^[0-9০-৯+ -]{6,20}$/u';

    // The fields of a notice that stand after its date.
    private const DATED = ['ends_on', 'in_news', 'is_urgent', 'is_pinned'];

    // An address on this site or any https one.
    public const PLACE = ['nullable', 'max:500', 'regex:~^(https://\S+|/(?!/)\S*)$~'];

    private const ICONS = ['review' => 'star', 'trainee' => 'people', 'alumni' => 'people', 'album' => 'picture', 'slide' => 'picture', 'block' => 'layout', 'news' => 'calendar', 'video' => 'play', 'demo' => 'play'];

    /** Every kind of record staff keep. */
    public static function kinds(): array
    {
        return [...array_keys(config('site.lists')), ...array_keys(config('site.people')), 'album', 'page', 'slide', 'block', 'news', 'link'];
    }

    public static function icon(string $kind): string
    {
        return self::ICONS[$kind] ?? 'text';
    }

    /** What a kind of record is: its model, names and fields. */
    public static function spec(string $kind): array
    {
        if ($list = config("site.lists.$kind")) {
            return ['model' => Item::class, 'column' => 'type', 'title' => 'title', 'label' => Site::label($list), 'one' => __($list['one']),
                'fields' => $kind === 'notice' ? ['title', ...array_diff($list['fields'], self::DATED), 'published_on', ...self::DATED, 'is_published'] : ['title', ...$list['fields'], 'published_on', 'is_published']]
                + ($kind === 'notice' ? self::notice() : []);
        }
        if ($people = config("site.people.$kind")) {
            return ['model' => Person::class, 'column' => 'kind', 'title' => 'name', 'label' => Site::label($people), 'one' => __($people['one']),
                'fields' => ['name', ...$people['fields'], 'is_published']];
        }

        return match ($kind) {
            'album' => ['model' => Album::class, 'column' => null, 'title' => 'title', 'label' => __('Photo gallery'), 'one' => __('Album'), 'fields' => ['title', 'held_on', 'is_published']],
            'page' => ['model' => Page::class, 'column' => null, 'title' => 'title', 'label' => __('Page texts'), 'one' => __('Page'), 'fields' => ['title', 'slug', 'menu', 'body', 'is_published']],
            'slide' => self::slide(),
            'block' => self::block(),
            'news' => ['model' => Item::class, 'column' => 'type', 'title' => 'title', 'label' => __('News'), 'one' => __('News item'), 'fields' => ['title', 'link', 'position', 'published_on', 'ends_on', 'is_published'],
                'own' => ['title' => [__('News (one line)'), 'text', 'required|string|max:200'], 'link' => [__('Where it leads (https://… or /notices of this site; optional)'), 'text', self::PLACE], 'ends_on' => [__('Show until (empty means always)'), 'date', 'nullable|date_format:Y-m-d|after_or_equal:published_on']]],
            'link' => ['model' => Link::class, 'column' => null, 'title' => 'label', 'label' => __('Quick links'), 'one' => __('Menu'), 'fields' => ['label', 'url', 'ends_on', 'is_urgent', 'is_published']],
            default => abort(404),
        };
    }

    /** What the form of a notice has that others do not. */
    private static function notice(): array
    {
        return [
            'own' => [
                'category' => [__('What it is about'), 'topic', 'nullable|string|max:80'],
                'file' => [__('The notice as a PDF, up to 20 MB (it is shown on the page)'), 'pdf', 'nullable|file|max:20480'],
                'image' => [__('A photo of the notice (optional)'), 'image', 'nullable|file|max:20480'],
                'published_on' => [__('Goes up on (a later date waits until then)'), 'date', 'required|date_format:Y-m-d'],
                'ends_on' => [__('Comes down after (empty means it stays)'), 'date', 'nullable|date_format:Y-m-d|after_or_equal:published_on'],
            ],
            'heads' => ['image' => __('Files'), 'published_on' => __('When and where it is seen')],
            'new' => ['in_news' => true],
        ];
    }

    /** A slide of the large picture. "heads" stand over the field they are named by; "new" is what a new one begins with. */
    private static function slide(): array
    {
        $own = [
            'title' => [__('Name of the slide'), 'text', 'required|string|max:200'],
            'show_title' => [__('Show this name at the bottom of the picture, small'), 'check', 'boolean'],
            'category' => [__('Small text beside it (such as Admission)'), 'text', 'nullable|string|max:40'],
            'link' => [__('Where the name leads, or a whole picture without its name (https://… or /notices of this site; optional)'), 'text', self::PLACE],
            'image' => [__('Large picture (best 1920 × 800 pixels)'), 'image', 'nullable|file|max:20480'],
            'image_small' => [__('Another picture for phones (best 1080 × 1560 pixels; optional)'), 'image', 'nullable|file|max:20480'],
            'show_whole' => [__('Show the whole picture, never cut (for a poster). Title, text and buttons then stand below it'), 'check', 'boolean'],
            'dark' => [__('How dark the picture is behind the text on a computer (from none to full)'), 'range', 'nullable|integer|min:0|max:100'],
            'side' => [__('Where the text stands'), 'choice', 'nullable|in:left,middle,right', 'of' => ['left' => [__('On the left')], 'middle' => [__('In the middle')], 'right' => [__('On the right')]]],
            'show_heading' => [__('Show the title'), 'check', 'boolean'],
            'heading' => [__('Large title'), 'text', 'nullable|string|max:200'],
            'show_note' => [__('Show the text'), 'check', 'boolean'],
            'note' => [__('Text below the title'), 'area', 'nullable|string|max:1000'],
            'show_buttons' => [__('Show the buttons'), 'check', 'boolean'],
        ];
        $own += self::buttons();

        return ['model' => Item::class, 'column' => 'type', 'title' => 'title', 'label' => __('Home page slides'), 'one' => __('Slide'), 'own' => $own,
            'fields' => [...array_keys($own), 'position', 'published_on', 'ends_on', 'is_published'],
            'heads' => ['title' => __('Name'), 'image' => __('Picture'), 'show_heading' => __('Title and text on the picture'), 'show_buttons' => __('Buttons'), 'position' => __('Order and dates')],
            'new' => ['side' => 'left', 'dark' => 90, 'show_title' => true, 'show_heading' => true, 'show_note' => true, 'show_buttons' => true, 'button_1_look' => 'gold', 'button_2_look' => 'clear', 'button_3_look' => 'clear']];
    }

    /** Up to three buttons: text, address and colour. */
    private static function buttons(): array
    {
        $looks = ['gold' => [__('Gold')], 'clear' => [__('Outline only')], 'blue' => [__('Blue')], 'red' => [__('Red')], 'white' => [__('White')]];
        $own = [];
        foreach ([1, 2, 3] as $n) {
            $own["button_$n"] = [__('Button :n', ['n' => Local::digits($n)]), 'text', 'nullable|string|max:200'];
            $own["button_{$n}_url"] = [__('Where it leads (https://… or /notices of this site)'), 'text', ["required_with:button_$n,button_{$n}_en", ...self::PLACE]];
            $own["button_{$n}_look"] = [__('Colour'), 'choice', 'nullable|in:'.implode(',', array_keys($looks)), 'of' => $looks];
        }

        return $own;
    }

    /** A section of the home page staff make themselves. "when" says which layouts a field is for. */
    private static function block(): array
    {
        $looks = collect(config('site.home.gallery'))->mapWithKeys(fn ($f, $key) => [str_replace('gallery_', '', $key) => $f]);
        $choice = fn (string $of) => [__($looks[$of][0]), 'choice', 'nullable|in:'.implode(',', array_keys($looks[$of]['of'])), 'of' => $looks[$of]['of']];
        $layouts = ['words' => [__('Text and picture'), 'M2 8h24M2 14h24M2 20h24M2 26h14M32 4h26v28H32z'], 'video' => [__('Video'), 'M2 3h56v30H2zM25 11v14l12-7z'],
            'cards' => [__('Cards'), 'M2 8h16v20H2zM22 8h16v20H22zM42 8h16v20H42z'], 'banner' => [__('Banner with a picture'), 'M2 3h56v30H2zM18 13h24M22 19h16M26 26h8']];
        $cards = config('site.cards');
        $own = [
            'layout' => [__('What kind of section'), 'choice', 'required|in:'.implode(',', array_keys($layouts)), 'of' => $layouts],
            'title' => [__('Title'), 'text', 'required|string|max:200'],
            'show_title' => [__('Show the title'), 'check', 'boolean'],
            'note' => [__('Text below the title'), 'area', 'nullable|string|max:1000'],
            'body' => [__('More text (optional)'), 'rich', 'nullable|string|max:400000'],
            'image' => [__('Picture'), 'image', 'nullable|file|max:20480'],
            'image_small' => [__('Another picture for phones (upright; optional)'), 'image', 'nullable|file|max:20480'],
            'dark' => [__('How dark the picture is behind the text'), 'range', 'nullable|integer|min:0|max:100'],
            'link' => [__('YouTube link of the video'), 'url', 'nullable|url:https|max:500'],
            'side' => [__('Where the text stands'), 'choice', 'nullable|in:left,middle,right', 'of' => ['left' => [__('On the left')], 'middle' => [__('In the middle')], 'right' => [__('On the right')]]],
            'cards' => [__('Cards'), 'rows', ['nullable', 'string', 'max:30000', Rows::rule($cards)], 'of' => $cards],
            ...self::buttons(),
            'ground' => $choice('ground'), 'gap' => $choice('gap'), 'place' => $choice('place'),
        ];

        return ['model' => Item::class, 'column' => 'type', 'title' => 'title', 'label' => __('Own sections'), 'one' => __('Own section'), 'own' => $own,
            'fields' => [...array_keys($own), 'published_on', 'ends_on', 'is_published'],
            'heads' => ['title' => __('Texts'), 'image' => __('Picture'), 'link' => __('Video'), 'cards' => __('Cards'), 'button_1' => __('Buttons'), 'ground' => __('Look of the section'), 'published_on' => __('Dates')],
            'when' => ['body' => 'words video', 'image' => 'words banner', 'image_small' => 'banner', 'dark' => 'banner', 'link' => 'video', 'side' => 'words video banner', 'cards' => 'cards', 'ground' => 'words video cards'],
            'new' => ['layout' => 'words', 'side' => 'left', 'dark' => 60, 'show_title' => true, 'ground' => 'auto', 'gap' => 'middle', 'place' => 'all', 'button_1_look' => 'gold', 'button_2_look' => 'clear', 'button_3_look' => 'clear']];
    }

    /** The records staff may choose from for a section: number => [name, what tells it from others]. */
    public static function choosable(string $kind, array $chosen): Collection
    {
        $spec = self::spec($kind);
        $newest = self::query($kind)->latest('id')->limit(300)->get();

        return $newest->concat($chosen ? self::query($kind)->whereKey(array_diff($chosen, $newest->modelKeys()))->get() : [])->toBase()
            ->mapWithKeys(fn ($r) => [$r->id => [(string) $r->t($spec['title']), $r->is_published ? mb_strimwidth((string) $r->getAttribute('note'), 0, 70, '…') : __('Not on the site')]]);
    }

    /** The fields of config/site.php and the like, with their names in the panel's language. */
    public static function named(iterable $fields): array
    {
        return collect($fields)->map(fn ($f) => [__($f[0])] + $f)->all();
    }

    public static function query(string $kind): Builder
    {
        $spec = self::spec($kind);

        return $spec['model']::query()->when($spec['column'], fn ($q, $column) => $q->where($column, $kind));
    }

    /** Those with a Bangla text that has no English beside it: the site opens in English. */
    public static function withoutEnglish(Builder $query, array $spec): Builder
    {
        return $query->where(function ($q) use ($spec) {
            foreach (self::texts($spec) as $text) {
                $q->orWhere(fn ($q) => $q->where($text, '!=', '')->where(fn ($q) => $q->whereNull("{$text}_en")->orWhere("{$text}_en", '')));
            }
        });
    }

    public static function lacksEnglish(Model $record, array $spec): bool
    {
        return collect(self::texts($spec))->contains(fn ($text) => (string) $record->$text !== '' && (string) $record->{"{$text}_en"} === '');
    }

    private static function texts(array $spec): array
    {
        return array_values(array_intersect([$spec['title'], 'body', 'note', 'heading', 'button_1', 'button_2', 'button_3'], $spec['fields']));
    }

    /** Those with the words in one of the columns. */
    public static function like(Builder $query, array $columns, string $words): Builder
    {
        return $query->where(function ($q) use ($columns, $words) {
            foreach (self::spellings($words) as $words) {
                $q->orWhereAny($columns, 'like', '%'.addcslashes($words, '%_\\').'%');
            }
        });
    }

    /** ড়, ঢ় and য় are one letter on some keyboards and two on others, and look the same. */
    public static function spellings(string $words): array
    {
        $two = ["\u{09A1}\u{09BC}", "\u{09A2}\u{09BC}", "\u{09AF}\u{09BC}"];
        $one = ["\u{09DC}", "\u{09DD}", "\u{09DF}"];

        return array_unique([str_replace($one, $two, $words), str_replace($two, $one, $words)]);
    }

    /** The menu: [icon, name, address, or the links under it]; null is a line between them. */
    public static function menu(): array
    {
        $list = fn (string $kind) => [self::spec($kind)['label'], route('staff.records.index', $kind)];

        return [
            ['home', __('Dashboard'), route('staff.dashboard')],
            ['mail', __('Messages'), route('staff.messages')],
            null,
            ['layout', __('Home page and design'), [[__('Arrange home page'), route('staff.home')], $list('slide'), [__('Slider design'), route('staff.section', 'slider')], $list('news'), [__('Design'), route('staff.design')]]],
            ['text', ...$list('notice')],
            ['book', __('Texts and files'), array_map($list, ['page', ...array_diff(array_keys(config('site.lists')), ['notice'])])],
            ['star', __('Reviews'), route('staff.records.index', 'review')],
            ['people', __('Trainees'), array_map($list, array_diff(array_keys(config('site.people')), ['review']))],
            ['picture', ...$list('album')],
            ['phone', __('Helpline'), route('staff.section', 'helpline')],
            null,
            ['school', 'LMS', array_map(fn ($page) => [$page['name'], $page['url']], self::lms())],
            ['stack', __("Teachers' repository"), route('staff.repo.index')],
            null,
            ['folder', __('File library'), route('staff.files')],
            null,
            ['calendar', __('Calendar'), route('staff.calendar')],
            ['eye', __('Visitors'), route('staff.visits')],
            ['pulse', __('Site health'), route('staff.health')],
            ['tune', __('Settings'), [[__('Site settings'), route('staff.settings')], $list('link')]],
            ['clock', __('Who changed what'), route('staff.activity')],
            ['bin', __('Trash'), route('staff.trash')],
        ];
    }

    /** What opens beside a page of the LMS (see public/js/lms.js), or as a page of its own. $from: [name, address] of the page it belongs to. */
    public static function beside(string $view, array $data, string $title, array $from): View
    {
        return view(request()->ajax() ? $view : 'staff.lms.page', $data + ['inside' => $view, 'title' => $title, 'from' => $from]);
    }

    /** The pages of the LMS in their order; "group" stands over the first of its kind, "on" are the routes that belong to it. */
    public static function lms(): array
    {
        $page = fn (string $icon, string $name, string $route, array $below = [], string $group = '') => ['icon' => $icon, 'name' => $name, 'route' => $route, 'url' => route("staff.lms.$route"), 'group' => $group, 'on' => array_map(fn ($r) => "staff.lms.$r", [$route, ...$below])];

        return [
            $page('home', __('Overview'), 'home'),
            $page('bell', __('Notices'), 'notices', ['notice', 'notice.show']),
            $page('book', __('Subjects and lessons'), 'subjects', ['subject', 'lesson', 'subject.progress', 'subject.shown', 'subject.copy'], __('Content')),
            $page('folder', __('Course materials'), 'materials', ['material', 'space']),
            $page('film', __('Class recordings'), 'recordings', ['recording']),
            $page('people', __('Trainees'), 'students', ['risk'], __('People')),
            $page('school', __('Teachers'), 'teachers', ['teachers.report', 'teachers.import', 'teacher', 'teacher.new', 'teacher.away', 'teacher.hand']),
            $page('pen', __('Assignments'), 'tasks', ['task', 'task.show'], __('Work')),
            $page('quiz', __('Quizzes and question bank'), 'quizzes', ['quiz', 'quiz.new', 'quiz.show', 'bank', 'bank.new', 'bank.question', 'bank.import']),
            $page('mark', __('Marks and results'), 'grades', ['grades.publish', 'grades.split', 'grades.import']),
            $page('file', __('Result sheet'), 'result', ['rules']),
            $page('layout', __('Tabulation sheet'), 'tabulation'),
            $page('chat', __('Questions and answers'), 'questions', ['question']),
            $page('page', __('Common questions'), 'faqs', ['faq']),
            $page('done', __('Attendance'), 'attendance', ['call', 'leave'], __('Classroom')),
            $page('page', __('Attendance register'), 'register'),
            $page('pulse', __('Practice Teaching'), 'schools', ['school', 'schools.give', 'folios']),
            $page('calendar', __('Routine'), 'routine', ['class', 'holiday', 'routine.print', 'moves']),
            $page('tune', __('LMS settings'), 'settings', [], __('Settings')),
            $page('clock', __('Who changed what'), 'log'),
            $page('bin', __('Trash'), 'bin'),
        ];
    }

    /** What can be begun in the LMS: [icon, name, address, does it open beside the page]. */
    public static function lmsNew(): array
    {
        return [
            ['bell', __('Notice'), route('staff.lms.notice'), true],
            ['book', __('Lesson'), route('staff.lms.subjects')],
            ['folder', __('Material'), route('staff.lms.material'), true],
            ['film', __('Class recording'), route('staff.lms.recording'), true],
            ['pen', __('Assignment'), route('staff.lms.task'), true],
            ['quiz', __('Quiz'), route('staff.lms.quiz.new'), true],
            ['calendar', __('Class'), route('staff.lms.class'), true],
            ['school', __('Teacher'), route('staff.lms.teacher.new'), true],
        ];
    }

    /** Is this the page an address of the menu opens, or one below it? */
    public static function here(string $url): bool
    {
        $now = url()->current();

        if ($url === route('staff.home') && in_array($now, [route('staff.section', 'slider'), route('staff.section', 'helpline')])) {
            return false; // They have their own places in the menu.
        }

        return $now === $url || (! in_array($url, [route('staff.dashboard'), route('staff.lms.home')]) && str_starts_with($now, "$url/"))
            || ($url === route('staff.home') && str_starts_with($now, route('staff.records.index', 'block')))
            || ($url === route('staff.records.index', 'review') && $now === route('staff.reviews.import'));
    }
}

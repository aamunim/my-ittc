<?php

namespace App\Support;

use App\Models\Learn\Material;
use App\Models\Learn\Subject;
use App\Models\Repo\Item;
use App\Models\Repo\Lecture;
use App\Models\Repo\Version;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Arr;
use Illuminate\Support\Collection;

/** The teachers' repository as data, for the MY ITTC app. A subject comes with all of its classes and files, so that the app has them without internet too. */
class RepoJson extends LearnTeacherJson
{
    protected static function pageIndex(array $d): array
    {
        return [
            'courses' => $d['courses']->all(),
            'asked' => self::list($d['asked'], fn ($n) => ['title' => $n->words(), 'to' => 'teachers/'.$n->data['go'][1]]),
            'found' => $d['found'] === null ? null : self::list($d['found']->take($d['most']), fn ($f) => self::line($f->subject, $f->lecture, $f->lecture->name(), $f->items->take(4)->pluck('title')->join(', ')) + ['badge' => Local::digits($f->lecture->position)]),
            'more' => ($d['found']?->count() ?? 0) > $d['most'] ? __('Only the first :n are shown. Add a word to find fewer.', ['n' => Local::digits($d['most'])]) : null,
            'subjects' => self::list($d['subjects'], fn (Subject $s) => ['mine' => in_array($s->id, $d['mine'])] + self::head($s, $d['lectures'][$s->id] ?? collect())),
            'late' => self::list($d['late'], fn (Version $v) => self::line($v->item->lecture->subject, $v->item->lecture, $v->item->title, $v->item->lecture->name()) + ['badge' => self::badge($v->file->ext)]),
        ];
    }

    protected static function pageSubject(array $d): array
    {
        return ['mine' => $d['mine'], 'by' => $d['subject']->taughtBy(), 'classes' => self::list($d['lectures'], fn (Lecture $l) => [
            'id' => $l->id, 'n' => Local::digits($l->position), 'number' => $l->number(), 'name' => $l->name(), 'state' => $l->state(), 'about' => $l->about, 'tip' => $l->tip,
            'sub' => $l->items->isEmpty() ? __('Nothing yet') : trans_choice(':n file|:n files', $l->items->count(), ['n' => Local::digits($l->items->count())]).($l->state() === 'some' ? ', '.__('no slides') : ''),
            'items' => self::list($l->items, self::item(...)),
        ])] + self::head($d['subject'], $d['lectures']);
    }

    /** One of the forms: of a class, of new files for it, or of a file. */
    public static function edit(string $what, Lecture $l, ?Item $i): JsonResponse
    {
        $kinds = fn (array $of) => array_map(fn ($key) => [$key, __(Item::KINDS[$key])], array_keys($of));
        $files = Arr::except(Item::KINDS, 'link');
        $where = $l->subject->t('name').', '.$l->number();

        return self::say(match ($what) {
            'class' => self::form($l->name(), "teachers/class/$l->id", __('Save'), [
                self::field('text', 'title', __('Title of the class'), $l->title, most: 200),
                self::field('area', 'about', __('What is covered'), $l->about, most: 5000),
                self::field('area', 'tip', __('A tip for the one who teaches it'), $l->tip, most: 5000),
            ], sub: $where),
            'files' => ['each' => true] + self::form(__('Add files'), "teachers/class/$l->id/files", __('Add'), [
                self::field('choice', 'kind', __('What it is'), options: [['', __('Decide by the type of file')], ...$kinds(Item::KINDS)]),
                self::field('files', 'files', __('Choose the files'), help: __('PowerPoint, PDF, Word, Excel, pictures or audio, 24 MB each. For a larger one or a video give a link.'), most: 20, accept: Item::types(), on: ['kind', '', ...array_keys($files)]),
                self::field('text', 'link', __('Link'), help: 'https://', most: 500, on: ['kind', 'link']),
                self::field('text', 'title', __('Title (optional)'), help: __('Empty: the name of the file.'), most: 200),
            ], sub: "$where: ".$l->name()),
            'item' => self::form($i->title, "teachers/file/$i->id", __('Save'), [
                ...($i->kind === 'link' ? [self::field('text', 'link', __('Link'), $i->link, most: 500)]
                    : [self::field('file', 'file', __('A newer version of the file'), help: __('The one now in use is kept and can be used again.'), accept: Item::types())]),
                self::field('text', 'title', __('Title'), $i->title, most: 200),
                ...($i->kind === 'link' ? [] : [self::field('choice', 'kind', __('What it is'), $i->kind, options: $kinds($files))]),
                self::field('choice', 'class', __('Class'), $l->id, options: Lecture::where('subject_id', $l->subject_id)->orderBy('position')->get()->map(fn ($one) => [(string) $one->id, Local::digits($one->position).'. '.$one->name()])->all()),
            ], $i->isOf(Learn::me()) ? ["teachers/file/$i->id", __('Delete')] : null, sub: $where),
        } + ['page' => 'repo.edit', 'csrf' => csrf_token()]);
    }

    /** What a subject is called, and how far its classes are. */
    private static function head(Subject $s, Collection $lectures): array
    {
        return ['id' => $s->id, 'name' => $s->t('name'), 'courses' => $s->batches->pluck('course')->unique()->join(', '), 'colour' => self::colour($s), 'states' => $lectures->map(fn ($l) => $l->state())->values()->all(),
            'ready' => $lectures->isEmpty() ? __('No classes yet') : __(':n of :all classes have slides', ['n' => Local::digits($lectures->filter(fn ($l) => $l->state() === 'slides')->count()), 'all' => Local::digits($lectures->count())])];
    }

    /** A line that opens a class. */
    private static function line(Subject $s, Lecture $l, string $title, string $more): array
    {
        return ['to' => "teachers/$s->id?class=$l->id", 'title' => $title, 'sub' => $s->t('name').($more === '' ? '' : ", $more"), 'colour' => self::colour($s)];
    }

    private static function item(Item $i): array
    {
        $of = fn (Version $v) => ['id' => $v->id] + self::file($v->file, route('teachers.file', $v->id), true);
        $all = $i->versions;

        return ['id' => $i->id, 'title' => $i->title, 'sub' => $i->about(), 'badge' => self::badge($i->version?->file->ext), 'link' => $i->kind === 'link' ? $i->link : null, 'file' => $i->version ? $of($i->version) : null,
            'versions' => $all->count() < 2 ? [] : $all->map(fn (Version $v, $n) => ['title' => __('Version :n', ['n' => Local::digits($n + 1)]), 'sub' => "$v->who, ".Local::shortDate($v->created_at), 'used' => $v->id === $i->version_id, 'file' => $of($v)])->reverse()->values()->all()];
    }

    private static function badge(?string $ext): string
    {
        return Material::KINDS[$ext ? Material::kindOf($ext) : 'link'][0];
    }
}

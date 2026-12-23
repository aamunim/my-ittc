<?php

namespace App\Support;

use App\Models\Learn\Binned;
use App\Models\Learn\File;
use App\Models\Learn\Lesson;
use App\Models\Learn\Material;
use App\Models\Learn\Task;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/** What the files of the LMS and the teachers' repository take on the server. */
class Space
{
    // A material younger than this, in days, may not have been seen yet.
    public const NEW = 14;

    /** Where a file can stand: [name, table, its columns]. */
    private static function places(): array
    {
        return [
            'lesson' => [__('PDFs of lessons'), 'learn_lessons', ['file_id']],
            'material' => [__('Course materials'), 'learn_materials', ['file_id', 'original_id']],
            'task' => [__('Files of assignments'), 'learn_tasks', ['file_id']],
            'paper' => [__('Papers handed in'), 'learn_paper_file', ['file_id']],
            'voice' => [__('Voices with marks'), 'learn_papers', ['voice_id']],
            'answer' => [__('Voices in answers'), 'learn_answers', ['voice_id']],
            'post' => [__('Files of notices'), 'learn_posts', ['file_id']],
            'repo' => [__("Teachers' repository"), 'repo_versions', ['file_id']],
        ];
    }

    /** @return Collection<string, object> each place that has files, the largest first: its "name", "size" and "count" */
    public static function used(): Collection
    {
        $all = collect();
        foreach (self::places() as $key => [$name, $table, $columns]) {
            $sum = File::query()->where(function ($q) use ($table, $columns) {
                foreach ($columns as $column) {
                    $q->orWhereIn('id', fn (Builder $in) => $in->select($column)->from($table)->whereNotNull($column));
                }
            })->selectRaw('count(*) as n, coalesce(sum(size), 0) as size')->toBase()->first();
            $sum->n && $all[$key] = (object) ['name' => $name, 'size' => (int) $sum->size, 'count' => (int) $sum->n];
        }

        $binned = File::whereKey(self::binned())->toBase()->get(['size']);
        $binned->isNotEmpty() && $all['bin'] = (object) ['name' => __('In the trash'), 'size' => (int) $binned->sum('size'), 'count' => $binned->count()];

        return $all->sortByDesc('size');
    }

    /** The largest files, each with where it stands in "place", and for some what it is called and its page in "title" and "url". */
    public static function largest(int $n): Collection
    {
        $files = File::orderByDesc('size')->limit($n)->get();
        $ids = $files->modelKeys();
        $at = [];
        foreach (self::places() as $key => [$name, $table, $columns]) {
            foreach ($columns as $column) {
                foreach (DB::table($table)->whereIn($column, $ids)->pluck($column) as $id) {
                    $at[$id] = [$key, $name];
                }
            }
        }
        $pages = collect()
            ->union(Lesson::whereIn('file_id', $ids)->with('chapter')->get()->mapWithKeys(fn ($l) => [$l->file_id => [$l->t('title'), route('staff.lms.subject', [$l->chapter->subject_id, 'lesson' => $l->id]), false]]))
            ->union(Task::whereIn('file_id', $ids)->get()->mapWithKeys(fn ($t) => [$t->file_id => [$t->t('title'), route('staff.lms.task.show', $t), true]]));
        foreach (Material::whereIn('file_id', $ids)->orWhereIn('original_id', $ids)->get() as $m) {
            foreach (array_filter([$m->file_id, $m->original_id]) as $id) {
                $pages[$id] = [$m->t('title'), route('staff.lms.material.show', $m), true];
            }
        }

        $binned = array_flip(self::binned());

        return $files->each(fn (File $f) => $f->setAttribute('place', $at[$f->id][1] ?? (isset($binned[$f->id]) ? __('In the trash') : __('Not used now')))->setAttribute('page', $pages[$f->id] ?? null));
    }

    /** Files of what was deleted, kept as long as it can be brought back. */
    private static function binned(): array
    {
        return Binned::pluck('files')->flatten()->all();
    }

    /** Materials with a file that no trainee has opened, the largest first. */
    public static function unopened(): \Illuminate\Database\Eloquent\Builder
    {
        return Material::with('subject', 'file', 'source')->where('is_published', true)->whereNotNull('file_id')->where('created_at', '<', now()->subDays(self::NEW))
            ->whereDoesntHave('readers', fn ($q) => $q->where('is_opened', true))->orderByDesc(File::select('size')->whereColumn('learn_files.id', 'learn_materials.file_id'))->orderBy('id');
    }
}

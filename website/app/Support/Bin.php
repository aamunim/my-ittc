<?php

namespace App\Support;

use App\Models\Learn\Binned;
use App\Models\Learn\File;
use App\Models\Repo\Lecture;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use RuntimeException;

/**
 * What is deleted in the LMS and the teachers' repository: kept for thirty days with everything the database deletes along with it, then gone.
 * What goes with what is read from the foreign keys, so a new table needs nothing here. Files stay where they are until then.
 */
class Bin
{
    /** Deletes a record into the bin. */
    public static function drop(Model $record, string $kind, string $title, ?string $place = null): void
    {
        DB::transaction(function () use ($record, $kind, $title, $place) {
            $rows = $freed = [];
            self::gather($record->getTable(), [$record->getKey()], $rows, $freed);
            Binned::create([
                'kind' => $kind, 'root' => $record->getTable().':'.$record->getKey(), 'title' => mb_substr($title, 0, 300), 'place' => $place === null ? null : mb_substr($place, 0, 300),
                'rows' => array_map(array_values(...), $rows), 'freed' => $freed, 'files' => self::files($rows), 'by' => mb_substr(Learn::me()?->name ?? (string) session('staff.name'), 0, 255),
            ]);
            // The repository's own models take their files along; here the files stay, so the rows go without them.
            foreach (array_reverse(self::ordered(array_filter(array_keys($rows), fn ($t) => str_starts_with($t, 'repo_')))) as $table) {
                DB::table($table)->whereIn('id', array_keys($rows[$table]))->delete();
            }
            $record->delete();
        });
    }

    /** Puts it back as it was. Null, or why it cannot be. */
    public static function restore(Binned $one): ?string
    {
        try {
            DB::transaction(function () use ($one) {
                [$first, $id] = explode(':', $one->root);
                if (DB::table($first)->where('id', $id)->exists()) {
                    throw new RuntimeException(__('It is there already.'));
                }
                foreach (self::ordered(array_keys($one->rows)) as $table) {
                    $rows = self::fitting($table, $one->rows[$table]);
                    if ($table === $first && ! $rows) {
                        throw new RuntimeException(self::missing($table, $one->rows[$table][0]));
                    }
                    foreach (array_chunk($rows, 100) as $some) {
                        DB::table($table)->insertOrIgnore($some);
                    }
                }
                if (! DB::table($first)->where('id', $id)->exists()) {
                    throw new RuntimeException(__('It cannot be brought back.'));
                }
                // A notice whose time went by meanwhile waits as a draft, and a holiday is told of again.
                match ($one->kind) {
                    'post' => DB::table($first)->where('id', $id)->where('goes_at', '<=', now())->update(['goes_at' => null]),
                    'repo-class' => Lecture::renumber((int) DB::table($first)->where('id', $id)->value('subject_id')),
                    'holiday' => DB::table($first)->where('id', $id)->update(['is_told' => false]),
                    default => null,
                };
                foreach ($one->freed as [$table, $column, $parent, $ids]) {
                    foreach (DB::table(self::parents($table)[$column][0])->where('id', $parent)->exists() ? array_chunk($ids, 500) : [] as $some) {
                        // What has been given another one meanwhile keeps that.
                        DB::table($table)->whereIn('id', $some)->whereNull($column)->update([$column => $parent]);
                    }
                }
                $one->delete();
            });
        } catch (RuntimeException $e) {
            if ($e::class !== RuntimeException::class) {
                throw $e;
            }

            return $e->getMessage();
        }

        return null;
    }

    /** Deletes it for good, with its files. */
    public static function wipe(Binned $one): void
    {
        $one->delete();
        File::whereKey($one->files)->get()->each->delete();
    }

    public static function wipeOld(): int
    {
        $old = Binned::where('created_at', '<', now()->subDays(Trash::DAYS))->get();
        $old->each(self::wipe(...));

        return $old->count();
    }

    /** All rows of a table, those the database deletes with them, and what it only takes them away from. */
    private static function gather(string $table, array $ids, array &$rows, array &$freed): void
    {
        $new = [];
        foreach (array_chunk($ids, 500) as $some) {
            foreach (DB::table($table)->whereIn('id', $some)->get() as $row) {
                isset($rows[$table][$row->id]) || $new[] = $row->id;
                $rows[$table][$row->id] = (array) $row;
            }
        }
        foreach ($new ? self::children($table) : [] as [$child, $column, $cascades]) {
            foreach (array_chunk($new, 500) as $some) {
                $found = DB::table($child)->whereIn($column, $some)->get();
                if (! $cascades) {
                    foreach ($found->groupBy($column) as $parent => $of) {
                        $freed[] = [$child, $column, (int) $parent, $of->pluck('id')->all()];
                    }
                } elseif ($found->isNotEmpty() && isset($found[0]->id)) {
                    self::gather($child, $found->pluck('id')->all(), $rows, $freed);
                } else {
                    foreach ($found as $row) {
                        $rows[$child][json_encode($row)] = (array) $row;
                    }
                }
            }
        }
    }

    /** The rows whose parents are there. Where the database would have emptied a column, it is emptied. */
    private static function fitting(string $table, array $rows): array
    {
        foreach (self::parents($table) as $column => [$parent, $empties]) {
            $there = [];
            foreach (array_chunk(array_values(array_unique(array_filter(array_column($rows, $column)))), 500) as $some) {
                $there += DB::table($parent)->whereIn('id', $some)->pluck('id', 'id')->all();
            }
            foreach ($rows as $i => $row) {
                if ($row[$column] !== null && ! isset($there[$row[$column]])) {
                    if ($empties) {
                        $rows[$i][$column] = null;
                    } else {
                        unset($rows[$i]);
                    }
                }
            }
        }

        return array_values($rows);
    }

    private static function missing(string $table, array $row): string
    {
        foreach (self::parents($table) as $column => [$parent, $empties]) {
            if (! $empties && $row[$column] !== null && ! DB::table($parent)->where('id', $row[$column])->exists()) {
                $what = Binned::where('root', "$parent:$row[$column]")->value('title');

                return $what ? __('Bring back “:title” first: it belongs there.', ['title' => $what]) : __('What it belongs to is not there any more.');
            }
        }

        return __('It cannot be brought back.');
    }

    /** Parents before children. */
    private static function ordered(array $tables): array
    {
        $done = [];
        while ($tables) {
            $free = array_filter($tables, fn ($t) => ! array_intersect(array_diff(array_column(self::parents($t), 0), [$t]), $tables));
            $done = [...$done, ...($free ?: $tables)];
            $tables = $free ? array_diff($tables, $free) : [];
        }

        return $done;
    }

    private static function files(array $rows): array
    {
        $ids = [];
        foreach ($rows as $table => $some) {
            foreach (self::parents($table) as $column => [$parent]) {
                $parent === 'learn_files' && array_push($ids, ...array_filter(array_column($some, $column)));
            }
        }

        return array_values(array_unique($ids));
    }

    /** @return array<string, array{string, bool}> the columns of a table that point to another: [that table, does the column go empty with it] */
    private static function parents(string $table): array
    {
        return self::keys()[$table] ?? [];
    }

    /** @return list<array{string, string, bool}> [table, column, do its rows go too] */
    private static function children(string $table): array
    {
        $all = [];
        foreach (self::keys() as $child => $columns) {
            foreach ($columns as $column => [$parent, $empties]) {
                $parent === $table && $all[] = [$child, $column, ! $empties];
            }
        }

        return $all;
    }

    private static function keys(): array
    {
        return once(function () {
            $keys = [];
            foreach (array_unique(array_column(Schema::getTables(), 'name')) as $table) {
                foreach (preg_match('/^(learn|repo)_/', $table) ? Schema::getForeignKeys($table) : [] as $key) {
                    $keys[$table][$key['columns'][0]] = [$key['foreign_table'], $key['on_delete'] === 'set null'];
                }
            }

            return $keys;
        });
    }

    public static function daysLeft(Binned $one): int
    {
        return max(0, (int) ceil(now()->diffInDays(CarbonImmutable::parse($one->created_at)->addDays(Trash::DAYS))));
    }

    /** [icon, what it is] */
    public static function kind(string $kind): array
    {
        return match ($kind) {
            'subject' => ['book', __('Subject')], 'chapter' => ['stack', __('Chapter')], 'lesson' => ['book', __('Lesson')], 'material' => ['folder', __('Material')], 'task' => ['pen', __('Assignment')],
            'quiz' => ['quiz', __('Quiz')], 'bank' => ['quiz', __('Question of the bank')], 'question' => ['chat', __('Question')], 'answer' => ['chat', __('Answer')], 'faq' => ['chat', __('Common question')],
            'school' => ['pulse', __('School')], 'class' => ['calendar', __('Class')], 'holiday' => ['calendar', __('Holiday')], 'recording' => ['film', __('Class recording')], 'post' => ['bell', __('Notice')],
            'trainee' => ['people', __('Trainee')], 'batch' => ['people', __('Batch')], 'call' => ['calendar', __('Attendance')],
            'repo-class' => ['folder', __("Class of the teachers' repository")], 'repo-file' => ['folder', __("File of the teachers' repository")], 'repo-version' => ['folder', __('Earlier version of a file')], default => ['bin', $kind],
        };
    }
}

<?php

namespace App\Models\Learn;

use App\Support\Local;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * A notice staff wrote for the LMS. Those it is for when it goes out are its readers, and each is told as of anything
 * new (see Notice). Nothing runs on the server by the clock: one whose time has come goes out with the first page of
 * the LMS that anyone opens, or the first phone that asks what is new.
 */
class Post extends Model
{
    public const ON_TOP = 7; // days

    protected $table = 'learn_posts';

    protected $guarded = [];

    protected function casts(): array
    {
        return ['to' => 'array', 'is_pinned' => 'boolean', 'goes_at' => 'immutable_datetime', 'told_at' => 'immutable_datetime'];
    }

    public function file(): BelongsTo
    {
        return $this->belongsTo(File::class);
    }

    public function readers(): HasMany
    {
        return $this->hasMany(PostReader::class);
    }

    /** sent, later or draft */
    public static function in(string $state): Builder
    {
        return match ($state) {
            'sent' => static::whereNotNull('told_at'),
            'later' => static::whereNull('told_at')->whereNotNull('goes_at'),
            default => static::whereNull('told_at')->whereNull('goes_at'),
        };
    }

    public function state(): string
    {
        return $this->told_at ? 'sent' : ($this->goes_at ? 'later' : 'draft');
    }

    /** Whom one can be sent to: "b3" => its name. */
    public static function choices(): array
    {
        return ['all' => __('All trainees')]
            + Batch::orderBy('course')->orderByDesc('name')->get()->mapWithKeys(fn ($b) => ["b$b->id" => $b->label()])->all()
            + Subject::where('is_published', true)->orderBy('position')->orderBy('id')->get()->mapWithKeys(fn ($s) => ["s$s->id" => $s->t('name')])->all()
            + ['teachers' => __('Teachers')];
    }

    /** The active ones behind a choice: ["student" or "teacher", their ids]. */
    public static function behind(string $choice): array
    {
        $id = (int) substr($choice, 1);

        return match (true) {
            $choice === 'teachers' => ['teacher', Teacher::where('is_active', true)->pluck('id')],
            $choice === 'all' => ['student', Student::where('is_active', true)->pluck('id')],
            $choice[0] === 'b' => ['student', Student::where('is_active', true)->where('batch_id', $id)->pluck('id')],
            default => ['student', Subject::where('is_published', true)->find($id)?->students()->pluck('id') ?? collect()],
        };
    }

    /** @return array{student: Collection, teacher: Collection} */
    public function people(): array
    {
        $all = collect($this->to)->map(self::behind(...))->groupBy(0)->map(fn ($some) => $some->flatMap(fn ($x) => $x[1])->unique()->values());

        return ['student' => $all['student'] ?? collect(), 'teacher' => $all['teacher'] ?? collect()];
    }

    /** "B.Ed 2026, A, Teachers" */
    public function forWhom(array $choices): string
    {
        return collect($this->to)->map(fn ($to) => $choices[$to] ?? null)->filter()->join(', ') ?: __('Nobody chosen yet');
    }

    /** Sends it once, whoever comes first. */
    public function send(): void
    {
        DB::transaction(function () {
            // As it is now: staff may just have changed it, or taken it back to the drafts.
            $post = static::lockForUpdate()->find($this->id);
            if (! $post || $post->told_at || ! $post->goes_at || $post->goes_at->isFuture()) {
                return;
            }
            $post->update(['told_at' => now()]);
            foreach ($post->people() as $as => $ids) {
                foreach ($ids->chunk(200) as $some) {
                    PostReader::insert($some->map(fn ($id) => ['post_id' => $post->id, "{$as}_id" => $id])->values()->all());
                }
                Notice::tell($as, $ids, 'post', $post->said(), "post-$post->id");
            }
        });
    }

    /** Those whose time has come. */
    public static function sendDue(): void
    {
        self::in('later')->where('goes_at', '<=', now())->get()->each(fn (self $post) => rescue(fn () => $post->send()));
    }

    /** Tells those who have not read it once more, but nobody twice in a day. */
    public function again(): int
    {
        $sum = 0;
        foreach (['student', 'teacher'] as $as) {
            $ids = $this->readers()->whereNull('read_at')->whereHas($as, fn ($q) => $q->where('is_active', true))->pluck("{$as}_id");
            $told = Notice::nudge($as, $ids, 'post', $this->said(), $once = "post-$this->id-".today()->format('ymd'));
            // It stands in their list once, as the newest.
            $this->notices()->whereIn("{$as}_id", $told)->where('once', '!=', $once)->delete();
            $sum += count($told);
        }

        return $sum;
    }

    /** Takes it out of everyone's sight: a draft again. */
    public function takeBack(): void
    {
        DB::transaction(function () {
            $post = static::lockForUpdate()->findOrFail($this->id);
            $post->notices()->delete();
            $post->readers()->delete();
            $post->update(['told_at' => null, 'goes_at' => null]);
        });
    }

    /** Those that stand on top of someone's first page. */
    public static function onTop(Student|Teacher $me): Collection
    {
        return static::where('is_pinned', true)->where('told_at', '>', now()->subDays(self::ON_TOP))->whereIn('id', PostReader::of($me)->select('post_id'))->latest('told_at')->get();
    }

    /** What was told of it. */
    public function notices(): Builder
    {
        return Notice::where('kind', 'post')->where(fn ($q) => $q->where('once', "post-$this->id")->orWhere('once', 'like', "post-$this->id-%"));
    }

    private function said(): array
    {
        return ['name' => [$this->title, $this->title], 'go' => ['notice', $this->id]];
    }

    /** "Today, 9:10 AM" */
    public static function at($time): string
    {
        return $time->isToday() ? __('Today').', '.Local::digits($time->format('g:i A')) : Quiz::at($time);
    }
}

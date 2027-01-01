<?php

namespace App\Models\Learn;

use App\Support\Local;
use App\Support\Video;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/** The recording of a class that was held, on YouTube or in a teacher's Google Drive, with its parts by the minute. */
class Recording extends Model
{
    public const WAITS = 14; // For so many days a class without its recording is asked about.

    protected $table = 'learn_recordings';

    protected $guarded = [];

    protected function casts(): array
    {
        return ['day' => 'immutable_date', 'parts' => 'array'];
    }

    public function subject(): BelongsTo
    {
        return $this->belongsTo(Subject::class);
    }

    public function batch(): BelongsTo
    {
        return $this->belongsTo(Batch::class);
    }

    /** Those this one may see, the newest first. */
    public static function of(Student|Teacher $who): Builder
    {
        return static::newest()->whereIn('subject_id', Subject::reaching($who)->select('id'))
            ->when(! $who->isTeacher(), fn ($q) => $q->where(fn ($q) => $q->whereNull('batch_id')->orWhere('batch_id', $who->batch_id)));
    }

    public static function newest(): Builder
    {
        return static::whereNotNull('link')->with('subject', 'batch')->select('learn_recordings.*')
            ->selectSub(DB::table('learn_recording_student')->selectRaw('count(*)')->whereColumn('recording_id', 'learn_recordings.id'), 'opened')
            ->orderByDesc('day')->orderByDesc('starts_at')->orderByDesc('id');
    }

    /**
     * The online classes of the last days that are over and have no recording yet, the newest first: each with its day in "on".
     *
     * @return Collection<int, ClassTime>
     */
    public static function missing(Builder|Teacher $of): Collection
    {
        $from = today()->subDays(self::WAITS - 1);
        $there = static::whereNotNull('class_id')->whereDate('day', '>=', $from)->get(['class_id', 'day'])->map(fn ($r) => "$r->class_id ".$r->day->toDateString())->flip();

        return ClassTime::days($of, $from, self::WAITS)->flatMap(fn ($classes, $date) => $classes
            ->filter(fn ($c) => $c->link && ! $c->off && $c->stands($date)->past && ! $there->has("$c->id $date") && ($c->on_day || $c->created_at?->toDateString() <= $date))
            ->each(fn ($c) => $c->on = $date))->sortByDesc(fn ($c) => "$c->on $c->starts_at")->values();
    }

    /** One that a class had on a day, new or there already. */
    public static function for(ClassTime $class, CarbonImmutable $day): self
    {
        return static::where('class_id', $class->id)->whereDate('day', $day)->first()
            ?? new self(['class_id' => $class->id, 'subject_id' => $class->subject_id, 'batch_id' => $class->batch_id, 'day' => $day,
                // It may have been held at another hour on that day.
                'starts_at' => ClassTime::days(ClassTime::whereKey($class->id), $day, 1)->first()->first()->starts_at ?? $class->starts_at]);
    }

    /** The class was not recorded: nobody is asked for it any more. */
    public static function none(ClassTime $class, CarbonImmutable $day, string $who): void
    {
        $one = self::for($class, $day);
        $one->exists || $one->fill(['who' => $who])->save();
    }

    /** The trainees it is for. */
    public function students(): Builder
    {
        return $this->subject->studying()->when($this->batch_id, fn ($q, $id) => $q->where('batch_id', $id));
    }

    public function open(Student $who): void
    {
        DB::table('learn_recording_student')->insertOrIgnore(['recording_id' => $this->id, 'student_id' => $who->id, 'opened_at' => now()]);
    }

    public function video(): ?string
    {
        return Video::id($this->link);
    }

    public function drive(): ?string
    {
        return Video::drive($this->link);
    }

    /** What the class was about, or of which day it is. */
    public function title(): string
    {
        return $this->about ?: __('Class of :day', ['day' => Local::shortDate($this->day)]);
    }

    /** "Today, 11:30 AM" */
    public static function at(string $day, ?string $time): string
    {
        $on = CarbonImmutable::parse($day);

        return collect([$on->isToday() ? __('Today') : ($on->isYesterday() ? __('Yesterday') : Local::shortDate($on)), $time ? ClassTime::time($time) : null])->filter()->join(', ');
    }

    public function when(): string
    {
        return self::at($this->day->toDateString(), $this->starts_at);
    }

    /** The parts from lines like "12:30 Kinds of question", in either language's digits. Null when a line cannot be read. */
    public static function read(?string $text): ?array
    {
        $all = [];
        foreach (preg_split('/\R/u', trim((string) $text), -1, PREG_SPLIT_NO_EMPTY) as $line) {
            if (trim($line) === '') {
                continue;
            }
            if (! preg_match('/^\s*(?:(\d{1,2}):)?(\d{1,3}):([0-5]\d)[\s\-–—.:]+(\S.*)$/u', strtr($line, array_combine(mb_str_split('০১২৩৪৫৬৭৮৯'), range(0, 9))), $m)) {
                return null;
            }
            // The name keeps the digits it was written with.
            $all[] = [(int) $m[1] * 3600 + (int) $m[2] * 60 + (int) $m[3], mb_substr(trim(mb_substr($line, -mb_strlen($m[4]))), 0, 150)];
        }
        usort($all, fn ($a, $b) => $a[0] <=> $b[0]);

        return $all;
    }

    /** "1:02:05" */
    public static function clock(int $second): string
    {
        $hours = intdiv($second, 3600);

        return $hours ? sprintf('%d:%02d:%02d', $hours, intdiv($second % 3600, 60), $second % 60) : sprintf('%d:%02d', intdiv($second, 60), $second % 60);
    }

    /** The parts as they are written in a form. */
    public function partsText(): string
    {
        return implode("\n", array_map(fn ($p) => self::clock($p[0]).' '.$p[1], $this->parts ?? []));
    }

    public function isTold(): bool
    {
        return $this->exists && Notice::where('once', "recording-$this->id")->exists();
    }

    /** Tells the trainees it is for, once each. */
    public function tell(): void
    {
        Notice::tell('student', $this->students()->pluck('id'), 'recording', ['name' => $this->subject->names(), 'day' => $this->day->toDateString(), 'go' => ['recording', $this->id]], "recording-$this->id");
    }
}

<?php

namespace App\Models\Learn;

use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** Another teacher takes a class on one day. */
class ClassCover extends Model
{
    protected $table = 'learn_class_covers';

    protected $guarded = [];

    protected function casts(): array
    {
        return ['day' => 'immutable_date'];
    }

    public function lesson(): BelongsTo
    {
        return $this->belongsTo(ClassTime::class, 'class_id');
    }

    public function teacher(): BelongsTo
    {
        return $this->belongsTo(Teacher::class);
    }

    /** Whoever has become the only teacher of a class is no stand-in for the days ahead: it is their own class. */
    public static function tidy(): void
    {
        static::whereDate('day', '>=', today())->with('lesson.teacher', 'lesson.subject.teachers')->get()
            ->filter(fn (self $cover) => $cover->lesson->ownTeachers()->modelKeys() === [$cover->teacher_id])->each->delete();
    }

    /** Gives the class of this day to someone else, or back to its own teacher (null), and tells them. Says whether anything changed. */
    public static function put(ClassTime $class, CarbonInterface $day, ?Teacher $to): bool
    {
        $was = $class->covers()->whereDate('day', $day)->first();
        $own = $class->ownTeachers();
        // One of its own teachers is no stand-in, unless another of them is named for it.
        if ($to && $own->contains($to) && $own->count() === 1) {
            $to = null;
        }
        if ($was?->teacher_id === $to?->id) {
            return false;
        }
        match (true) {
            ! $to => $was->delete(),
            (bool) $was => $was->update(['teacher_id' => $to->id]),
            default => $class->covers()->create(['day' => $day, 'teacher_id' => $to->id]),
        };
        // The link of that day was the room of whoever had it before.
        $class->links()->whereDate('day', $day)->delete();
        if ($day->isPast() && ! $day->isToday()) {
            return true;
        }
        $data = ['name' => $class->subject->names(), 'day' => $day->toDateString(), 'go' => ['routine']];
        $was && Notice::tell('teacher', [$was->teacher_id], 'uncover', $data);
        $to && Notice::tell('teacher', [$to->id], 'cover', $data);
        Notice::tell('teacher', $own->pluck('id')->diff([$to?->id, $was?->teacher_id]), $to ? 'covered' : 'yours', $data);

        return true;
    }
}

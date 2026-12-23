<?php

namespace App\Models\Learn;

use Closure;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Collection as Models;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Collection;

/** What an assignment and a quiz share: more time for some of its trainees. */
trait TakesMoreTime
{
    public function extensions(): HasMany
    {
        return $this->hasMany(Extension::class);
    }

    /** @return Collection<int, Extension> */
    public function moreFor(Student $who): Collection
    {
        return $this->extensions->filter(fn (Extension $e) => $e->isFor($who));
    }

    /** For orWhereHas: one that this trainee has, still running at that moment. */
    private static function runs(Student $me, string $from): Closure
    {
        return fn (Builder $q) => $q->where('until', '>=', $from)->where(fn ($q) => $q->where('student_id', $me->id)->when($me->batch_id, fn ($q) => $q->orWhere('batch_id', $me->batch_id)));
    }

    /** For afterQuery, which also comes by when only a column was asked for. */
    private static function whole(Closure $do): Closure
    {
        return fn (Collection $some) => $some instanceof Models ? $do($some) : $some;
    }

    /** Changes a value of this one for the trainee who looks at it. It is not a change to be saved. */
    private function shown(string $key, mixed $value): void
    {
        $this->setAttribute($key, $value);
        $this->syncOriginalAttribute($key);
    }
}

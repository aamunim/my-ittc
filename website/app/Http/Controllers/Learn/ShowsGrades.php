<?php

namespace App\Http\Controllers\Learn;

use App\Models\Learn\Batch;
use App\Support\Gradebook;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;
use Illuminate\Pagination\LengthAwarePaginator;

/** The gradebook of one subject and batch: for teachers in their subjects, and for staff in all. */
trait ShowsGrades
{
    private const PAGE = 60; // more boxes than this times four may be too many for the server

    /** $first: with nothing chosen it opens the first subject and batch. */
    protected function book(Request $request, Builder $subjects, bool $first = false): array
    {
        $subjects = (clone $subjects)->with('batches')->get();
        $of = $subjects->find($request->integer('subject')) ?? ($first || $subjects->count() === 1 ? $subjects->first() : null);
        $batches = Batch::whereHas('students', fn ($q) => $q->where('is_active', true))->when($of?->batches->isNotEmpty(), fn ($q) => $q->whereKey($of->batches->modelKeys()))->orderBy('course')->orderByDesc('name')->get();
        $batch = $batches->find($request->integer('batch')) ?? ($first || $batches->count() === 1 ? $batches->first() : null);
        if (! $of || ! $batch) {
            return compact('subjects', 'of', 'batches', 'batch') + ['rows' => null];
        }
        $all = Gradebook::rows($of, Gradebook::students($of, $batch));
        $page = max(1, $request->integer('page'));

        return compact('subjects', 'of', 'batches', 'batch') + ['split' => Gradebook::split($of), 'all' => $all,
            'rows' => new LengthAwarePaginator($all->forPage($page, self::PAGE)->values(), $all->count(), self::PAGE, $page, ['path' => $request->url(), 'query' => $request->except('page')])];
    }
}

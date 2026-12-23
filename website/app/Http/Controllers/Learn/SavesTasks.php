<?php

namespace App\Http\Controllers\Learn;

use App\Models\Learn\File;
use App\Models\Learn\Notice;
use App\Models\Learn\Task;
use App\Support\Bin;
use App\Support\Learn;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;
use Illuminate\Support\Arr;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/** Saves an assignment: for teachers, and for staff. */
trait SavesTasks
{
    /** The subjects are those it may be given in. */
    protected function saveTask(Request $request, Task $task, Builder $subjects): Task
    {
        $data = $request->validate([
            'title' => 'required_without:title_en|nullable|string|max:200', 'title_en' => 'nullable|string|max:200',
            'subject_id' => ['required', Rule::in((clone $subjects)->pluck('id'))], 'batch_id' => ['nullable', Rule::exists('learn_batches', 'id')],
            'body' => 'nullable|string|max:20000', 'file' => 'nullable|file', 'due_on' => 'required|date_format:Y-m-d',
            'rubric' => 'array|max:12', 'rubric.*.0' => 'nullable|string|max:100', 'rubric.*.1' => 'nullable|integer|between:1,100',
        ], ['title.required_without' => __('Please write the title.'), 'subject_id.*' => __('Please choose the subject.'), 'due_on.*' => __('Please give the last day.'), 'rubric.*.1.*' => __('Points go from 1 to 100.')]);
        $rubric = collect($data['rubric'] ?? [])->filter(fn ($r) => filled($r[0] ?? null) && filled($r[1] ?? null))->map(fn ($r) => [trim($r[0]), (int) $r[1]])->values()->all();
        // What is being marked keeps its points and its class.
        if ($task->exists && $task->papers()->whereIn('state', ['draft', 'done'])->exists()) {
            $rubric = $task->rubric;
        }
        if ($task->exists && $task->papers()->exists()) {
            $data['subject_id'] = $task->subject_id;
            $data['batch_id'] = $task->batch_id;
        }
        if (! $rubric) {
            throw ValidationException::withMessages(['rubric' => __('Say what the marks are for, with the points.')]);
        }
        $wasSeen = $task->exists && $task->is_published;
        $old = null;
        if ($request->hasFile('file')) {
            $old = $task->file;
            $task->file_id = File::keep($request->file('file'), [...File::DOCUMENTS, ...File::PICTURES])->id;
        }
        $task->fill(['title' => $data['title'] ?? '', 'rubric' => $rubric, 'counts' => $request->boolean('counts'), 'is_published' => $request->boolean('is_published')] + Arr::only($data, ['title_en', 'subject_id', 'batch_id', 'body', 'due_on']))->save();
        $old?->delete();
        if ($task->is_published && ! $wasSeen) {
            $this->tellTask($task);
        }
        // Another last day: what was cut for being late is counted again.
        if ($task->wasChanged('due_on')) {
            $this->scoreAgain($task);
        }

        return $task;
    }

    protected function scoreAgain(Task $task): void
    {
        foreach ($task->papers()->whereNotNull('marks')->with('task.extensions', 'student')->get() as $paper) {
            $paper->score($paper->marks, Learn::me()?->name ?? (string) session('staff.name'));
            $paper->save();
        }
    }

    protected function tellTask(Task $task): void
    {
        $task->load('subject.batches');
        Notice::tell('student', $task->students()->pluck('id'), 'task', ['name' => $task->names(), 'go' => ['task', $task->id]], "task-$task->id");
    }

    /** Takes an assignment away. Not once papers have come. */
    protected function dropTask(Task $task): bool
    {
        if ($task->papers()->exists()) {
            return false;
        }
        Bin::drop($task, 'task', $task->t('title'), $task->subject->t('name'));

        return true;
    }
}

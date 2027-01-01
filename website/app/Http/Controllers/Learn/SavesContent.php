<?php

namespace App\Http\Controllers\Learn;

use App\Models\Learn\Chapter;
use App\Models\Learn\ClassTime;
use App\Models\Learn\File;
use App\Models\Learn\Lesson;
use App\Models\Learn\Material;
use App\Models\Learn\Recording;
use App\Models\Learn\Subject;
use App\Support\Calendar;
use App\Support\Video;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;
use Illuminate\Support\Arr;
use Illuminate\Support\Collection;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/** Saves lessons and materials: for staff, and for teachers when the settings let them. */
trait SavesContent
{
    protected function saveLesson(Request $request, Subject $subject, Lesson $lesson): Lesson
    {
        // One that is hidden saves itself while it is being made, so it need not be complete.
        $whole = ! $lesson->exists || $lesson->is_published;
        $data = $request->validate([
            'title' => 'required_without:title_en|nullable|string|max:200', 'title_en' => 'nullable|string|max:200',
            'chapter' => ['nullable', Rule::exists('learn_chapters', 'id')->where('subject_id', $subject->id)],
            'new_chapter' => 'required_without:chapter|nullable|string|max:200', 'new_chapter_en' => 'nullable|string|max:200',
            'kind' => ['required', Rule::in(array_keys(Lesson::KINDS))],
            'link' => [Rule::requiredIf($whole && $request->input('kind') === 'video'), 'nullable', 'string', 'max:500'], 'file' => 'nullable|file',
            'body' => 'nullable|string|max:20000', 'length' => 'nullable|integer|min:1|max:2000', 'opens_on' => 'nullable|date',
        ], [
            'title.required_without' => __('Please write the title.'), 'new_chapter.required_without' => __('Please choose a chapter, or write a new one.'),
            'link.required' => __('Please give the YouTube link of the video.'),
        ]);
        if ($data['kind'] === 'video' && ($whole || filled($data['link'] ?? null)) && ! Video::id($data['link'])) {
            $this->refuse('link', __('This is not a link of a YouTube video. For example https://youtu.be/…'));
        }
        if ($whole && $data['kind'] === 'file' && ! $request->hasFile('file') && ! $lesson->file_id) {
            $this->refuse('file', __('Please choose the PDF.'));
        }
        if ($whole && $data['kind'] === 'text' && blank($data['body'] ?? null)) {
            $this->refuse('body', __('Please write the lesson.'));
        }
        $old = null;
        if ($data['kind'] === 'file' && $request->hasFile('file')) {
            $old = $lesson->file;
            $lesson->file_id = File::keep($request->file('file'), ['pdf'])->id;
        }
        $chapter = filled($data['new_chapter'] ?? null)
            ? $subject->chapters()->create(['title' => $data['new_chapter'], 'title_en' => $data['new_chapter_en'] ?? null, 'position' => 1 + (int) $subject->chapters()->max('position')])
            : Chapter::find($data['chapter']);
        if ($lesson->chapter_id !== $chapter->id) {
            $lesson->position = 1 + (int) $chapter->lessons()->max('position');
        }
        $lesson->fill(['title' => $data['title'] ?? ''] + Arr::only($data, ['title_en', 'kind', 'body', 'length', 'opens_on']) + ['chapter_id' => $chapter->id]);
        $lesson->link = $data['kind'] === 'video' ? ($data['link'] ?? null) : null;
        $lesson->save();
        $old?->delete();

        return $lesson;
    }

    /** One material from its form. Several files at once make several, named after the files. */
    protected function saveMaterial(Request $request, Subject $subject, Material $material): int
    {
        $data = $request->validate([
            'title' => 'nullable|string|max:200', 'title_en' => 'nullable|string|max:200',
            'lesson' => 'nullable|integer', 'what' => ['required', Rule::in(['file', 'note', 'link'])],
            'files' => 'nullable|array|max:20', 'files.*' => 'file', 'pdf' => 'nullable|file',
            'link' => 'required_if:what,link|nullable|string|max:500|url:https,http', 'body' => 'required_if:what,note|nullable|string|max:60000',
        ], ['link.required_if' => __('Please give the link.'), 'body.required_if' => __('Please write the note.'), 'files.max' => __('At most 20 files at once.')]);
        $lesson = filled($data['lesson'] ?? null) ? $subject->lessons()->where('learn_lessons.id', $data['lesson'])->firstOrFail()->id : null;
        $common = ['subject_id' => $subject->id, 'lesson_id' => $lesson, 'is_downloadable' => $request->boolean('is_downloadable')];
        $title = ['title' => $data['title'] ?? '', 'title_en' => $data['title_en'] ?? null];
        $named = filled($data['title'] ?? null) || filled($data['title_en'] ?? null);

        if ($data['what'] !== 'file') {
            $named || $this->refuse('title', __('Please write the title.'));
            $old = [$material->file, $material->source];
            $material->fill($common + $title + ['kind' => $data['what'], 'link' => $data['what'] === 'link' ? $data['link'] : null, 'body' => $data['what'] === 'note' ? $data['body'] : null, 'file_id' => null, 'original_id' => null])->save();
            array_map(fn ($file) => $file?->delete(), $old);

            return 1;
        }

        $types = [...File::DOCUMENTS, ...File::PICTURES, ...array_diff(File::SOUNDS, ['webm'])];
        $files = File::keepAll($request->file('files', []), $types, 'files');
        if ($request->hasFile('pdf')) {
            array_push($files, ...File::keepAll([$request->file('pdf')], ['pdf'], 'pdf', $files));
        }
        if (! $files) {
            ($material->file_id || $material->original_id) || $this->refuse('files', __('Please choose a file.'));
            $named || $this->refuse('title', __('Please write the title.'));
            $material->fill($common + $title)->save();

            return 1;
        }

        // A PowerPoint or Word file cannot be shown on a page: its PDF is, when that came along.
        $office = collect($files)->filter(fn ($f) => in_array(Material::kindOf($f->ext), ['slides', 'word']));
        $pdfs = collect($files)->where('ext', 'pdf');
        $sets = [];
        foreach ($office as $file) {
            $pdf = $office->count() === 1 && $pdfs->count() === 1 ? $pdfs->first() : $pdfs->first(fn ($p) => mb_strtolower($p->name) === mb_strtolower($file->name));
            $pdfs = $pdfs->reject(fn ($p) => $p->is($pdf));
            $sets[] = ['kind' => Material::kindOf($file->ext), 'original_id' => $file->id, 'file_id' => $pdf?->id, 'name' => $file->name];
        }
        foreach ([...$pdfs, ...collect($files)->filter(fn ($f) => in_array(Material::kindOf($f->ext), ['audio', 'picture']))] as $file) {
            // The PDF copy added later to a PowerPoint that is there.
            $copy = $material->original_id && count($files) === 1 && $file->ext === 'pdf';
            $sets[] = $copy ? ['kind' => $material->kind, 'original_id' => $material->original_id, 'file_id' => $file->id, 'name' => $file->name]
                : ['kind' => Material::kindOf($file->ext), 'original_id' => null, 'file_id' => $file->id, 'name' => $file->name];
        }
        if ($material->exists && count($sets) > 1) {
            array_map(fn ($f) => $f->delete(), $files);
            $this->refuse('files', __('Choose one file here, with its PDF copy if it is a PowerPoint or Word file.'));
        }
        foreach ($sets as $i => $set) {
            $name = $set['name'];
            unset($set['name']);
            $one = $i ? new Material : $material;
            $old = array_filter([$one->file, $one->source], fn ($f) => $f && ! in_array($f->id, [$set['file_id'], $set['original_id']]));
            $one->fill($common + ($named && count($sets) === 1 ? $title : ['title' => mb_substr($name, 0, 200), 'title_en' => null]) + $set + ['link' => null, 'body' => null])->save();
            array_map(fn ($file) => $file->delete(), $old);
        }

        return count($sets);
    }

    /** The recording asked for: that of a class on a day ("class" and "day"), or a new one. */
    protected function recordingOf(Request $request): Recording
    {
        $day = Calendar::day($request->input('day'));
        $id = $request->integer('class');
        $class = $id && $day ? self::heldOn(ClassTime::whereKey($id), $day)->first() : null;
        abort_if($id && ! $class, 404);

        return $class ? Recording::for($class, $day) : new Recording(['day' => $day ?? today()]);
    }

    /** These classes as they stand on this day: with their hour when one is moved there, and without those moved away. */
    private static function heldOn(Builder $of, CarbonImmutable $day): Collection
    {
        return ClassTime::days($of, $day, 1)->first()->reject(fn ($c) => $c->isGone());
    }

    /** Whose recording it is stands when it is of a class of the routine; otherwise the form says it. */
    protected function saveRecording(Request $request, Recording $one, ?Subject $subject = null): Recording
    {
        $free = ! $one->class_id;
        $data = $request->validate([
            'link' => 'required|string|max:500', 'about' => 'nullable|string|max:200', 'parts' => 'nullable|string|max:10000',
        ] + ($free ? ['day' => 'required|date_format:Y-m-d|before_or_equal:today', 'batch_id' => ['nullable', Rule::exists('learn_batches', 'id')]] + ($subject ? [] : ['subject_id' => ['required', Rule::exists('learn_subjects', 'id')]]) : []),
            ['link.required' => __('Please give the link of the video.'), 'day.before_or_equal' => __('The class has not been held yet.')], ['subject_id' => __('Subject'), 'day' => __('Day'), 'batch_id' => __('Batch')]);
        Video::id($data['link']) ?? Video::drive($data['link']) ?? $this->refuse('link', __('This is not a link of a video on YouTube or Google Drive. For example https://youtu.be/…'));
        $parts = Recording::read($data['parts'] ?? null) ?? $this->refuse('parts', __('Write each part on its own line: the minute and its name, for example 12:30 Kinds of question.'));
        if ($free) {
            $one->fill(['subject_id' => $subject->id ?? $data['subject_id'], 'batch_id' => $data['batch_id'] ?? null, 'day' => $day = CarbonImmutable::parse($data['day'])]);
            // The class of the routine it must be of, when there is only one.
            $classes = self::heldOn(ClassTime::where('subject_id', $one->subject_id)->where('batch_id', $one->batch_id), $day)->reject(fn ($c) => Recording::for($c, $day)->exists);
            if ($classes->count() === 1) {
                $one->fill(['class_id' => $classes->first()->id, 'starts_at' => $classes->first()->starts_at]);
            }
        }
        $one->fill(['link' => $data['link'], 'about' => $data['about'] ?? null, 'parts' => $parts ?: null])->save();
        $request->boolean('tell') && $one->tell();

        return $one;
    }

    protected function refuse(string $field, string $why): never
    {
        throw ValidationException::withMessages([$field => $why]);
    }
}

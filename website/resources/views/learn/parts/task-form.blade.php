{{-- What an assignment is: for teachers, and for staff. --}}
@php $rubric = old('rubric', $task->rubric); $rows = max(4, count($rubric) + 1); $fresh = ! old('_token'); @endphp
<label class="fld"><span>{{ __('Title in Bangla') }}</span><input name="title" value="{{ old('title', $task->title) }}" maxlength="200"></label>
<label class="fld"><span>{{ __('Title in English') }}</span><input name="title_en" value="{{ old('title_en', $task->title_en) }}" maxlength="200"></label>
<label class="fld"><span>{{ __('Subject') }}</span><select name="subject_id" required><option value="">{{ __('Choose') }}</option>@foreach ($subjects as $s)<option value="{{ $s->id }}" @selected((int) old('subject_id', $task->subject_id) === $s->id)>{{ $s->t('name') }}</option>@endforeach</select></label>
<label class="fld"><span>{{ __('Batch') }}</span><select name="batch_id"><option value="">{{ __('All who learn the subject') }}</option>@foreach ($batches as $b)<option value="{{ $b->id }}" @selected((int) old('batch_id', $task->batch_id) === $b->id)>{{ $b->label() }}</option>@endforeach</select></label>
<label class="fld"><span>{{ __('What to do') }}</span><textarea name="body" rows="8" maxlength="20000">{{ old('body', $task->body) }}</textarea><small>{{ __('Lines that begin with a dash (-) become a list.') }}</small></label>
<label class="fld"><span>{{ __('A file to go with it, if any') }}</span><input type="file" name="file" accept=".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.jpg,.jpeg,.png,.webp">@if ($task->file)<small>{{ __('Now: :name. Choose another only to replace it.', ['name' => $task->file->name.'.'.$task->file->ext]) }}</small>@endif</label>
<label class="fld"><span>{{ __('Last day') }}</span><input type="date" name="due_on" value="{{ old('due_on', $task->due_on?->toDateString()) }}" required></label>
<div class="fld"><span>{{ __('What the marks are for') }}</span>
    @for ($i = 0; $i < $rows; $i++)
        <div class="rub"><input name="rubric[{{ $i }}][0]" value="{{ $rubric[$i][0] ?? '' }}" maxlength="100" aria-label="{{ __('For what') }}"><input type="number" name="rubric[{{ $i }}][1]" value="{{ $rubric[$i][1] ?? '' }}" min="1" max="100" aria-label="{{ __('Points') }}"></div>
    @endfor
    <small>{{ __('Leave a line empty to drop it. Once marking has begun this cannot change.') }}</small></div>
<label class="ck check"><input type="checkbox" name="counts" value="1" @checked($fresh ? $task->counts : old('counts'))><span>{{ __('Counts towards the in-course total') }}</span></label>
<label class="ck check"><input type="checkbox" name="is_published" value="1" @checked($fresh ? $task->is_published : old('is_published'))><span>{{ __('Trainees see it') }}</span></label>

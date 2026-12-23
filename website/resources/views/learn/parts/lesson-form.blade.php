{{-- The fields of a lesson: for teachers, and for staff, whose form saves itself ($auto) and has the chapters beside it. --}}
@php $l = $lesson; $kind = old('kind', $l->kind); @endphp
<label class="fld"><span>{{ __('Title in Bangla') }}</span><input name="title" value="{{ old('title', $l->title) }}" maxlength="200"></label>
<label class="fld"><span>{{ __('Title in English') }}</span><input name="title_en" value="{{ old('title_en', $l->title_en) }}" maxlength="200"></label>
<label class="fld"><span>{{ __('Chapter') }}</span>
    <select name="chapter">
        @unless ($auto ?? false)<option value="">{{ __('A new chapter, named below') }}</option>@endunless
        @foreach ($subject->chapters as $c)<option value="{{ $c->id }}" @selected((int) old('chapter', $l->chapter_id ?? $subject->chapters->last()->id) === $c->id)>{{ $c->t('title') }}</option>@endforeach
    </select></label>
@unless ($auto ?? false)
<div class="two-of">
    <label class="fld"><span>{{ __('New chapter in Bangla') }}</span><input name="new_chapter" value="{{ old('new_chapter') }}" maxlength="200"></label>
    <label class="fld"><span>{{ __('New chapter in English') }}</span><input name="new_chapter_en" value="{{ old('new_chapter_en') }}" maxlength="200"></label>
</div>
@endunless
<label class="fld"><span>{{ __('What kind') }}</span>
    <select name="kind" data-kind>@foreach (App\Models\Learn\Lesson::KINDS as $key => $label)<option value="{{ $key }}" @selected($kind === $key)>{{ __($label) }}</option>@endforeach</select></label>
<label class="fld" data-for="video"><span>{{ __('YouTube link') }}</span><input name="link" value="{{ old('link', $l->link) }}" placeholder="https://youtu.be/…" maxlength="500"></label>
<label class="fld" data-for="file"><span>PDF</span><input type="file" name="file" accept=".pdf">@if ($l->file)<small>{{ __('Now: :name. Choose another only to replace it.', ['name' => $l->file->name.'.pdf']) }}</small>@endif</label>
<label class="fld" data-for="video file"><span>{{ __('How many minutes or pages') }}</span><input type="number" name="length" value="{{ old('length', $l->length) }}" min="1" max="2000"></label>
<label class="fld"><span>{{ __('Text of the lesson, or what to do') }}</span><textarea name="body" rows="7" maxlength="20000">{{ old('body', $l->body) }}</textarea><small>{{ __('Lines that begin with a dash (-) become a list.') }}</small></label>
<label class="fld"><span>{{ __('Opens on (empty: now)') }}</span><input type="date" name="opens_on" value="{{ old('opens_on', $l->opens_on?->format('Y-m-d')) }}"></label>

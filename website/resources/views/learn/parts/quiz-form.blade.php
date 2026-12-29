{{-- What a quiz is: for teachers, and for staff. --}}
@php $fresh = ! old('_token'); $chosen = $fresh ? $picked : array_map('intval', (array) old('questions', [])); @endphp
<label class="fld"><span>{{ __('Title in Bangla') }}</span><input name="title" value="{{ old('title', $quiz->title) }}" maxlength="200"></label>
<label class="fld"><span>{{ __('Title in English') }}</span><input name="title_en" value="{{ old('title_en', $quiz->title_en) }}" maxlength="200"></label>
<div class="two-of"><label class="fld"><span>{{ __('Opens') }}</span><input type="datetime-local" name="opens_at" value="{{ old('opens_at', $quiz->opens_at->format('Y-m-d\TH:i')) }}" required></label><label class="fld"><span>{{ __('Closes') }}</span><input type="datetime-local" name="closes_at" value="{{ old('closes_at', $quiz->closes_at->format('Y-m-d\TH:i')) }}" required></label></div>
@if ($begun)<p><b>{{ __('Someone has taken it already, so its questions, minutes and batch stay as they are. When you change when it closes, those who are taking it now get that too.') }}</b></p>@else
    <label class="fld"><span>{{ __('Batch') }}</span><select name="batch_id"><option value="">{{ __('All who learn the subject') }}</option>@foreach ($batches as $b)<option value="{{ $b->id }}" @selected((int) old('batch_id', $quiz->batch_id) === $b->id)>{{ $b->label() }}</option>@endforeach</select></label>
    <div class="two-of"><label class="fld"><span>{{ __('Minutes') }}</span><input type="number" name="minutes" value="{{ old('minutes', $quiz->minutes) }}" min="1" max="300"><small>{{ __('Empty: until it closes.') }}</small></label><label class="fld"><span>{{ __('Questions for each trainee') }}</span><input type="number" name="draws" value="{{ old('draws', $quiz->draws) }}" min="1" max="200"><small>{{ __('Empty: all that are chosen. Fewer: each gets others.') }}</small></label></div>
@endif
<label class="ck check"><input type="checkbox" name="tells_now" value="1" @checked($fresh ? $quiz->tells_now : old('tells_now'))><span>{{ __('Show the right answers as soon as one finishes. Otherwise when the quiz closes.') }}</span></label>
<label class="ck check"><input type="checkbox" name="counts" value="1" @checked($fresh ? $quiz->counts : old('counts'))><span>{{ __('Counts towards the in-course total') }}</span></label>
<label class="ck check"><input type="checkbox" name="is_published" value="1" @checked($fresh ? $quiz->is_published : old('is_published'))><span>{{ __('Trainees see it') }}</span></label>
@unless ($begun)
    <h2 class="gap">{{ __('Its questions') }}</h2>
    @forelse ($groups as $name => $questions)
        <fieldset class="qset"><legend>{{ $name }}</legend>@foreach ($questions as $q)<label class="ck check"><input type="checkbox" name="questions[]" value="{{ $q->id }}" @checked(in_array($q->id, $chosen))><span>{{ $q->body }}</span></label>@endforeach</fieldset>
    @empty <p>{{ __('This subject has no questions in the bank yet.') }}</p>
    @endforelse
@endunless

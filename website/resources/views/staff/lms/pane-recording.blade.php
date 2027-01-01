{{-- The recording of a class: new, or one to change. --}}
@if ($one->exists)<form id="drop" method="post" action="{{ route('staff.lms.recording.delete', $one) }}" data-ask="{{ __('Delete the recording? The video itself stays where it is.') }}">@csrf @method('DELETE')</form>@endif
@if ($one->class_id && ! $one->exists)<form id="none" method="post" action="{{ route('staff.lms.recording.none') }}">@csrf<input type="hidden" name="class" value="{{ $one->class_id }}"><input type="hidden" name="day" value="{{ $one->day->toDateString() }}"></form>@endif
<header><div><h2>{{ $one->subject?->t('name') ?? __('New recording') }}</h2>@if ($one->class_id)<small>{{ collect([$one->when(), $one->batch?->label()])->filter()->join(', ') }}</small>@endif</div></header>
<form method="post" action="{{ route('staff.lms.recording', array_filter([$one->id])) }}" data-send>@csrf
    <div class="in">
        @if (! $one->class_id)
            <label class="fld"><span>{{ __('Subject') }}</span><select name="subject_id" required><option value="">{{ __('Choose') }}</option>@foreach ($subjects as $s)<option value="{{ $s->id }}" @selected((int) old('subject_id', $one->subject_id) === $s->id)>{{ $s->t('name') }}</option>@endforeach</select></label>
            <label class="fld"><span>{{ __('Batch') }}</span><select name="batch_id"><option value="">{{ __('All who learn the subject') }}</option>@foreach ($batches as $b)<option value="{{ $b->id }}" @selected((int) old('batch_id', $one->batch_id) === $b->id)>{{ $b->label() }}</option>@endforeach</select></label>
            <label class="fld"><span>{{ __('Day of the class') }}</span><input type="date" name="day" value="{{ old('day', $one->day->toDateString()) }}" max="{{ today()->toDateString() }}" required></label>
        @elseif (! $one->exists)<input type="hidden" name="class" value="{{ $one->class_id }}"><input type="hidden" name="day" value="{{ $one->day->toDateString() }}">@endif
        @include('learn.parts.recording-form')
    </div>
    <footer><button class="btn">{{ __('Save') }}</button>@if ($one->video() || $one->drive())<a class="btn line" href="{{ $one->link }}" target="_blank" rel="noopener noreferrer"><x-icon name="play"/>{{ __('See the video') }}</a>@endif @if ($one->exists)<button class="link" type="submit" form="drop">{{ __('Delete the recording') }}</button>@elseif ($one->class_id)<button class="link" type="submit" form="none">{{ __('It was not recorded') }}</button>@endif</footer>
</form>

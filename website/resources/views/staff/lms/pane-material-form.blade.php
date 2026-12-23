@php $place = old('place', $material->subject_id ? "$material->subject_id:$material->lesson_id" : ''); @endphp
<header><div><h2>{{ $material->exists ? $material->t('title') : __('New material') }}</h2></div></header>
<form method="post" action="{{ route('staff.lms.material', array_filter([$material->id])) }}" enctype="multipart/form-data" data-send="stay">
    @csrf
    <div class="in">
        <label class="fld"><span>{{ __('Where it shows') }}</span>
            <select name="place" required>
                <option value="">{{ __('Choose') }}</option>
                @foreach ($subjects as $s)
                    <optgroup label="{{ $s->t('name') }}">
                        <option value="{{ $s->id }}:" @selected($place === "$s->id:")>{{ __('For the whole subject') }}</option>
                        @foreach ($s->lessons as $l)<option value="{{ $s->id }}:{{ $l->id }}" @selected($place === "$s->id:$l->id")>{{ $l->t('title') }}</option>@endforeach
                    </optgroup>
                @endforeach
            </select></label>
        @include('learn.parts.material-form')
    </div>
    <footer><button class="btn">{{ $material->exists ? __('Save') : __('Add') }}</button>@if ($f = $material->file ?? $material->source)<a class="btn line" href="{{ route('staff.lms.file', $f) }}" target="_blank" rel="noopener">{{ __('See the file now in use') }}</a>@endif</footer>
</form>

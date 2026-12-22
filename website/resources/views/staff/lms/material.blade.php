@extends('staff.layout')
@section('title', $material->exists ? $material->t('title') : __('New material'))
@php $place = old('place', $material->subject_id ? "$material->subject_id:$material->lesson_id" : ''); @endphp
@section('content')
    <p class="crumb"><a href="{{ route('staff.lms.materials') }}">{{ __('Course materials') }}</a></p>
    <h1>{{ $material->exists ? $material->t('title') : __('New material') }}</h1>
    <form method="post" action="{{ route('staff.lms.material', array_filter([$material->id])) }}" enctype="multipart/form-data" data-guard>
        @csrf
        <fieldset>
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
        </fieldset>
        <div class="save"><button class="btn">{{ __('Save') }}</button>@if ($f = $material->file ?? $material->source)<a href="{{ route('staff.lms.file', $f) }}" target="_blank" rel="noopener">{{ __('See the file now in use') }}</a>@endif</div>
    </form>
    @if ($material->exists)<form method="post" action="{{ route('staff.lms.material.delete', $material) }}" data-ask="{{ __(':title: delete it? The file goes too.', ['title' => $material->t('title')]) }}">@csrf @method('DELETE')<button class="link">{{ __('Delete the material') }}</button></form>@endif
@endsection

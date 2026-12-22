@extends('staff.layout')
@section('title', __('LMS settings'))
@php
    use App\Support\{Learn, Local};
    $state = old('state', Learn::state());
    $act = old('act', $fee['act']);
    $open = old('act') ? old('open', []) : $fee['open'];
    $states = ['off' => __('Nobody can enter, and the LMS is not in the menu'), 'test' => __('Only teachers and the rolls written below can enter'), 'on' => __('All active trainees can enter')];
    $acts = ['none' => __('The LMS says nothing about fees'), 'remind' => __('A yellow message at the top, everything open'), 'limit' => __('Choose below what stays open'), 'lock' => __('Opens by itself once they pay')];
@endphp
@section('content')
    <h1>{{ __('LMS settings') }}</h1>
    <form method="post" action="{{ route('staff.lms.settings') }}" data-guard>
        @csrf @method('PUT')
        <fieldset class="choices-of">
            <legend>{{ __('LMS on or off') }}</legend>
            @foreach (Learn::STATES as $key => $label)
                <label class="sel"><input type="radio" name="state" value="{{ $key }}" @checked($state === $key)><span><b>{{ __($label) }}</b><small>{{ $states[$key] }}</small></span></label>
            @endforeach
            <div class="field"><label for="testers">{{ __('Rolls on trial (with commas or on separate lines)') }}</label><textarea id="testers" name="testers" rows="2">{{ old('testers', Learn::raw('testers')) }}</textarea></div>
        </fieldset>
        <fieldset class="choices-of" id="fee">
            <legend>{{ __('When fees are overdue') }}</legend>
            @foreach (Learn::ACTS as $key => $label)
                <label class="sel"><input type="radio" name="act" value="{{ $key }}" @checked($act === $key)><span><b>{{ __($label) }}</b><small>{{ $acts[$key] }}</small></span></label>
            @endforeach
            <div class="field parts-of">
                <b>{{ __('What stays open when some parts are closed') }}</b>
                @foreach (Learn::PARTS as $key => $label)
                    <label class="check"><input type="checkbox" name="open[]" value="{{ $key }}" @checked(in_array($key, $open))> {{ __($label) }}</label>
                @endforeach
            </div>
            <div class="pair">
                <div class="field"><label for="days">{{ __('How many days after the date of the instalment') }}</label><input id="days" type="number" name="days" min="0" max="365" value="{{ old('days', $fee['days']) }}" required></div>
                <div class="field"><label for="min">{{ __('When at least this much is due (taka)') }}</label><input id="min" type="number" name="min" min="0" max="1000000" value="{{ old('min', $fee['min']) }}" required></div>
            </div>
            <p class="note">{{ __('By the saved rule it now touches :caught of :count trainees. To exempt someone, press "Exempt" on this page:', ['caught' => Local::digits($caught), 'count' => Local::digits($count)]) }} <a href="{{ route('staff.lms.students') }}">{{ __('Trainees') }}</a></p>
        </fieldset>
        <fieldset>
            <legend>{{ __('Handing in assignments') }}</legend>
            <div class="pair">
                <div class="field"><label for="late">{{ __('Work handed in after the last day') }}</label><select id="late" name="late">@foreach (Learn::LATE as $key => $label)<option value="{{ $key }}" @selected(old('late', Learn::late()) === $key)>{{ __($label) }}</option>@endforeach</select></div>
                <div class="field"><label for="cap">{{ __('Most MB in one hand-in (up to 24)') }}</label><input id="cap" type="number" name="cap" min="1" max="{{ Learn::MOST }}" value="{{ old('cap', Learn::cap()) }}" required></div>
            </div>
        </fieldset>
        <fieldset>
            <legend>{{ __('Parts of the in-course marks') }}</legend>
            @include('staff.lms.split', ['split' => App\Support\Gradebook::split()])
            <p class="note">{{ __('They must add up to 100. Write 0 for a part you do not use. A subject with its own parts gets them on this page:') }} <a href="{{ route('staff.lms.grades') }}">{{ __('Marks and results') }}</a></p>
        </fieldset>
        <fieldset>
            <legend>{{ __('Teachers, questions and answers') }}</legend>
            <label class="check"><input type="checkbox" name="teachers_add" value="1" @checked(old('act') ? old('teachers_add') : Learn::teachersAdd())> {{ __('Teachers can add lessons and materials to their own subjects') }}</label>
            <label class="check"><input type="checkbox" name="anonymous" value="1" @checked(old('act') ? old('anonymous') : Learn::anonymous())> {{ __('Trainees can hide their names from classmates when they ask (teachers see them)') }}</label>
        </fieldset>
        <div class="save"><button class="btn">{{ __('Save') }}</button></div>
    </form>
@endsection

@extends('learn.layout')
@section('title', __('Link of the online class'))
@section('content')
    @include('learn.parts.back', ['to' => route('learn.routine', ['from' => $day->toDateString()]), 'label' => __('Class routine')])
    <h1>{{ __('Link of the online class') }}</h1>
    <p class="sub">{{ $about }}</p>
    <form class="form" method="post" action="{{ route('learn.class.link', [$class->id, $day->toDateString()]) }}">@csrf
        @if ($google)
            @php $now = old('how', $how); @endphp
            @unless ($can)<div class="say warn-say"><p>{{ __('Connect your Google account once, and the link is made here and the attendance filled in by itself.') }}</p><a class="btn blue sm" href="{{ route('learn.online') }}">{{ __('Connect Google') }}</a></div>@endunless
            <fieldset class="fld how"><legend>{{ __('How it is held') }}</legend>
                <label><input type="radio" name="how" value="meet" @checked($now === 'meet')> <span>{{ $meet ? __('Google Meet, with the link made here') : __('Google Meet: make the link for me') }}</span></label>
                <label><input type="radio" name="how" value="own" @checked($now !== 'meet')> <span>{{ __('With a link of my own, or not online') }}</span></label>
            </fieldset>
            <label class="of-meet"><input type="checkbox" name="auto" value="1" @checked(old('how') ? old('auto') : $meet?->is_auto ?? true)> <span>{{ __('Fill in the attendance by itself when the class is over') }}</span></label>
            <label class="of-meet"><input type="checkbox" name="record" value="1" @checked(old('how') ? old('record') : $meet?->is_recorded)> <span>{{ __('Record it by itself and give the recording to the trainees') }}</span></label>
            <p class="of-meet">{{ __('For accounts that may record in Google Meet; free Gmail cannot. What to do once in Google Drive: Account, Google account.') }}</p>
            <p class="of-meet">{{ __('Free Gmail stops Meet after 1 hour. For a longer class everyone joins again with the same link, and both parts are counted.') }}</p>
        @endif
        <label class="fld of-own"><span>{{ __('Link') }}</span><input name="link" value="{{ old('link', $class->link) }}" placeholder="https://meet.google.com/…" maxlength="2000" inputmode="url" autocomplete="off"><small>{{ __('From Google Meet, Zoom or another. Empty: the class is not online.') }}</small></label>
        @if ($choices)<label class="fld"><span>{{ __('For which days') }}</span><select name="for">@foreach ($choices as [$key, $name])<option value="{{ $key }}" @selected(old('for', $for) === $key)>{{ $name }}</option>@endforeach</select></label>@endif
        @if ($note)<p>{{ $note }}</p>@endif
        <button class="btn blue">{{ __('Save') }}</button>
    </form>
@endsection

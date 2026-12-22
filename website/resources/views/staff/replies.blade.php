@extends('staff.layout')
@section('title', __('Ready replies'))
@section('content')
    <p class="crumb"><a href="{{ route('staff.messages') }}">{{ __('Messages') }}</a></p>
    <h1>{{ __('Ready replies') }}</h1>
    <p>{{ __('Keep here what you write again and again. Choose its name when you answer a message, and the text is filled in. To remove one, empty both its name and text.') }}</p>
    <form method="post" action="{{ route('staff.replies') }}" data-guard>
        @csrf @method('PUT')
        @foreach (old('replies', [...$replies, ...array_fill(0, min(3, max(0, 15 - count($replies))), ['title' => '', 'text' => ''])]) as $i => $r)
            <fieldset>
                <legend class="sr">{{ __('Reply :i', ['i' => App\Support\Local::digits($i + 1)]) }}</legend>
                <div class="field"><label for="t{{ $i }}">{{ __('Name') }}</label><input id="t{{ $i }}" name="replies[{{ $i }}][title]" value="{{ $r['title'] ?? '' }}" maxlength="60"></div>
                <div class="field"><label for="x{{ $i }}">{{ __('Text') }}</label><textarea id="x{{ $i }}" name="replies[{{ $i }}][text]" rows="3" maxlength="1000">{{ $r['text'] ?? '' }}</textarea></div>
            </fieldset>
        @endforeach
        <div class="save"><button class="btn">{{ __('Save') }}</button></div>
    </form>
@endsection

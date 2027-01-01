{{-- Back from Google: whose account it will be, or what came of it. In the phone's browser nobody is signed in. --}}
@extends('learn.layout')
@section('title', __('Google account'))
@section('content')
    <div class="lg">
        <h1>{{ __('Google account') }}</h1>
        @if ($ticket)
            <p>{{ __('Google account “:account” will be connected to:', ['account' => $name]) }}</p>
            <p class="say"><b>{{ $who->called() }}</b><br>{{ $who->isTeacher() ? __('Teacher') : __('Roll').' '.App\Support\Local::digits($who->code) }}</p>
            <form method="post" action="{{ route('learn.google') }}">@csrf<input type="hidden" name="ticket" value="{{ $ticket }}"><button class="btn blue">{{ __('Yes, connect it') }}</button></form>
            <p>{{ __('If this is not you, close this page. Nothing is connected then.') }}</p>
        @else
            <p @class(['say', 'ok-say' => $fine]) role="status">{{ $words }}</p>
        @endif
    </div>
@endsection

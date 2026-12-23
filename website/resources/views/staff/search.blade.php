@extends('staff.layout')
@section('title', __('Search'))
@section('content')
    <h1>{{ __('Search') }}</h1>
    <form class="find" role="search">
        <input type="search" name="q" value="{{ $words }}" placeholder="{{ request()->routeIs('staff.lms.*') ? __('Go to a page, find a trainee, or start something') : __('Type a notice, name, page or setting') }}" aria-label="{{ __('Search') }}" maxlength="80">
        <button class="btn line">{{ __('Search') }}</button>
    </form>
    <div class="box found">@include('staff.found')</div>
@endsection

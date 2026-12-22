@extends('staff.layout')
@section('title', __('LMS: worth a call'))
@section('content')
    <p class="crumb"><a href="{{ route('staff.lms.home') }}">LMS</a></p>
    <h1>{{ __('Worth a call') }}</h1>
    <p>{{ __('The last 60 days: 14 days away from the LMS, two or more assignments not handed in, or attendance under 75%.') }}</p>
    <ul class="records box">@forelse ($students as $s)@include('staff.lms.risk-one')@empty<li><div class="grow">{{ __('Nobody now.') }}</div></li>@endforelse</ul>
@endsection

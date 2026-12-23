{{-- What otherwise opens beside a page, as a page of its own. --}}
@extends('staff.layout')
@section('title', $title)
@section('content')
    <p class="crumb"><a href="{{ $from[1] }}">{{ $from[0] }}</a></p>
    <div class="box pane">@include($inside)</div>
@endsection

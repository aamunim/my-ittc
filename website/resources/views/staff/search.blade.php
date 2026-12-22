@extends('staff.layout')
@section('title', 'খুঁজুন')
@section('content')
    <h1>খুঁজুন</h1>
    <form class="find" role="search">
        <input type="search" name="q" value="{{ $words }}" placeholder="নোটিশ, নাম, পাতা বা সেটিং লিখুন" aria-label="খুঁজুন" maxlength="80">
        <button class="btn line">খুঁজুন</button>
    </form>
    <div class="box found">@include('staff.found')</div>
@endsection

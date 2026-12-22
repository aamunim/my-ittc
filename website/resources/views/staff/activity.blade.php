@extends('staff.layout')
@section('title', 'কে কী বদলেছেন')
@section('content')
    <h1>কে কী বদলেছেন</h1>
    @include('staff.log')
    {{ $activities->links('parts.pages') }}
@endsection

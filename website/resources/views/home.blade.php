@extends('layout')
@section('body', 'home')
@section('content')
    @include('home.'.$site->design)
@endsection

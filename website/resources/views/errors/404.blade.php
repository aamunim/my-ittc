@extends('layout')
@section('title', 'পাতাটা পাওয়া যায়নি')
@section('head')
    <h1>পাতাটা পাওয়া যায়নি</h1>
    <p>ঠিকানাটা হয়তো বদলে গেছে। ওপরের মেনু থেকে খুঁজে নিন।</p>
@endsection
@section('content')
    <p class="calls"><a class="btn" href="{{ route('home') }}">হোম পেজে যান</a></p>
@endsection

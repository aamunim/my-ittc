@extends('staff.layout')
@section('title', 'LMS: খোঁজ নেওয়া দরকার')
@section('content')
    <p class="crumb"><a href="{{ route('staff.lms.home') }}">LMS</a></p>
    <h1>যাঁদের খোঁজ নেওয়া দরকার</h1>
    <p>গত ৬০ দিনের হিসাব: ১৪ দিন LMS-এ না ঢোকা, দুই বা তার বেশি অ্যাসাইনমেন্ট জমা না দেওয়া, বা উপস্থিতি ৭৫%-এর কম।</p>
    <ul class="records box">@forelse ($students as $s)@include('staff.lms.risk-one')@empty<li><div class="grow">এখন কেউ নেই।</div></li>@endforelse</ul>
@endsection

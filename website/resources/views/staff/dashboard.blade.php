@extends('staff.layout')
@section('title', 'শুরু')
@php use App\Support\Local; @endphp
@section('content')
    <h1>কী করতে চান?</h1>
    <ul class="quick">
        <li><a href="{{ route('staff.records.create', 'notice') }}"><b>নোটিশ দিন</b>{{ Local::digits($counts['notice'] ?? 0) }}টা আছে</a></li>
        <li><a href="{{ route('staff.records.index', 'album') }}"><b>ছবি যোগ করুন</b>{{ Local::digits($photos) }}টা আছে</a></li>
        <li><a href="{{ route('staff.records.create', 'trainee') }}"><b>প্রশিক্ষণার্থী যোগ করুন</b>{{ Local::digits($counts['trainee'] ?? 0) }} জন আছেন</a></li>
        <li><a href="{{ route('staff.records.create', 'blog') }}"><b>ব্লগ লিখুন</b>{{ Local::digits($counts['blog'] ?? 0) }}টা লেখা আছে</a></li>
        <li><a href="{{ route('staff.records.index', 'page') }}"><b>পাতার লেখা বদলান</b>ইতিহাস, ভর্তি, কারিকুলাম…</a></li>
        <li><a href="{{ route('staff.design') }}"><b>ডিজাইন বদলান</b>এখন চলছে {{ config("site.designs.$site->design.name") }}</a></li>
    </ul>
    <div class="split">
        <section>
            <h2>আসা বার্তা</h2>
            <p>{{ $messages ? 'গত ৭ দিনে '.Local::digits($messages).'টা বার্তা এসেছে।' : 'গত ৭ দিনে কোনো বার্তা আসেনি।' }}</p>
            <p><a href="{{ route('staff.messages') }}">সব বার্তা</a></p>
        </section>
        <section>
            <h2>শেষ বদলগুলো</h2>
            @include('staff.log')
            <p><a href="{{ route('staff.activity') }}">সব বদল</a></p>
        </section>
    </div>
@endsection

@extends('staff.layout')
@section('title', 'শুরু')
@php use App\Support\Local; @endphp
@section('content')
    <h1>{{ match (true) { now()->hour < 5 => 'শুভ রাত্রি', now()->hour < 12 => 'শুভ সকাল', now()->hour < 16 => 'শুভ দুপুর', now()->hour < 19 => 'শুভ বিকেল', default => 'শুভ সন্ধ্যা' } }}, {{ session('staff.name') }}</h1>
    <p class="lead">{{ ['রবিবার', 'সোমবার', 'মঙ্গলবার', 'বুধবার', 'বৃহস্পতিবার', 'শুক্রবার', 'শনিবার'][now()->dayOfWeek] }}, {{ Local::date(now()) }}</p>
    <div class="fast">@include('staff.new')</div>
    <div class="split">
        <section class="box">
            <h2>আজকের কাজ</h2>
            <ul class="todo">
                @forelse ($todo as [$icon, $tone, $title, $note, $button, $url])
                    <li>
                        <span class="mark {{ $tone }}"><x-icon :name="$icon"/></span>
                        <div><b>{{ $title }}</b><small>{{ $note }}</small></div>
                        <a class="btn line small" href="{{ $url }}">{{ $button }}</a>
                    </li>
                @empty
                    <li><span class="mark green"><x-icon name="done"/></span><div><b>সব কাজ শেষ</b><small>উত্তর বাকি নেই, ঠিক করার মতো কিছুও নেই।</small></div></li>
                @endforelse
            </ul>
        </section>
        <div class="stack">
        <section class="box visits">
            <h2>এই সপ্তাহের ভিজিটর</h2>
            <p class="figure"><b>{{ Local::digits(number_format($visitors->sum())) }}</b> জন @include('staff.change')</p>
            @include('staff.bars')
            <p><small>@if ($pages->isNotEmpty())বেশি দেখা: {{ $pages->pluck(0)->join(', ') }}@else গোনা এই মাত্র শুরু হয়েছে।@endif</small></p>
            <p><a href="{{ route('staff.visits') }}">পুরো হিসাব</a></p>
        </section>
        <section class="box">
            <h2>শেষ বদলগুলো</h2>
            @include('staff.log')
            <p><a href="{{ route('staff.activity') }}">সব বদল</a></p>
        </section>
        </div>
    </div>
@endsection

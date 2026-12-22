@extends('staff.layout')
@section('title', 'ক্যালেন্ডার')
@php use App\Support\Local; $name = fn ($m) => mb_substr(Local::date($m), 2); @endphp
@section('content')
    <div class="title">
        <h1>{{ $name($month) }}</h1>
        <nav class="row" aria-label="মাস বদলান">
            <a class="btn line small" href="{{ route('staff.calendar', ['month' => $month->subMonth()->format('Y-m')]) }}">আগের মাস</a>
            @if (! $month->isCurrentMonth())<a class="btn line small" href="{{ route('staff.calendar') }}">এই মাস</a>@endif
            <a class="btn line small" href="{{ route('staff.calendar', ['month' => $month->addMonth()->format('Y-m')]) }}">পরের মাস</a>
        </nav>
    </div>
    <p class="lead">কোন দিন কী সাইটে আসে, আর কী সরে যায়। দিনের "+" চাপলে সেই তারিখের নোটিশ লেখা যায়, সেদিন থেকে নিজেই সাইটে আসবে।</p>
    <div class="month box">
        <div class="week" aria-hidden="true">@foreach (['রবি', 'সোম', 'মঙ্গল', 'বুধ', 'বৃহস্পতি', 'শুক্র', 'শনি'] as $d)<b>{{ $d }}</b>@endforeach</div>
        <ol>
            @foreach ($days as $day)
                @php $list = $on[$day->toDateString()] ?? []; @endphp
                <li @class(['other' => ! $day->isSameMonth($month), 'today' => $day->isToday(), 'free' => ! $list])>
                    <div><time datetime="{{ $day->toDateString() }}">{{ Local::digits($day->day) }}<span> {{ mb_substr(Local::shortDate($day), mb_strlen(Local::digits($day->day)) + 1) }}</span></time><a href="{{ route('staff.records.create', ['notice', 'date' => $day->toDateString()]) }}" aria-label="{{ Local::shortDate($day) }}: নতুন নোটিশ">+</a></div>
                    @foreach ($list as $e)
                        <a @class(['entry', 'ends' => $e['ends'], 'off' => $e['off']]) href="{{ $e['url'] }}"><small>{{ $e['what'] }}{{ $e['ends'] ? ', শেষ দিন' : '' }}{{ $e['off'] ? ', সাইটে নেই' : '' }}</small><span>{{ $e['title'] }}</span></a>
                    @endforeach
                </li>
            @endforeach
        </ol>
    </div>
@endsection

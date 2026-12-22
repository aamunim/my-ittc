@extends('staff.layout')
@section('title', 'LMS: '.$subject->t('name'))
@php use App\Support\Local; @endphp
@section('content')
    <p class="crumb"><a href="{{ route('staff.lms.subjects') }}">বিষয় ও পাঠ</a></p>
    <div class="title"><h1>{{ $subject->t('name') }}</h1><a class="btn line" href="{{ route('staff.lms.material', ['subject' => $subject->id]) }}">ম্যাটেরিয়াল যোগ করুন</a><a class="btn blue" href="{{ route('staff.lms.lesson', $subject) }}"><x-icon name="plus"/>পাঠ যোগ করুন</a></div>
    <div class="split">
        <section class="box lms"><h2>পাঠের তালিকা</h2>
            @if ($chapters->isEmpty())<p>এখনো কোনো পাঠ নেই।</p>@else<p>তীর চেপে ক্রম বদলান। ছাত্রদের পর্দায় সাথে সাথে বদলাবে।</p>@endif
            @foreach ($chapters as $c)
                <details class="chap">
                    <summary><b>{{ Local::digits($loop->iteration) }}. {{ $c->t('title') }}</b> <small>নাম বদলান</small></summary>
                    <form class="line-form" method="post" action="{{ route('staff.lms.chapter', $c) }}">@csrf @method('PUT')
                        <label>নাম<input name="title" value="{{ $c->title }}" maxlength="200"></label><label>নাম (ইংরেজি)<input name="title_en" value="{{ $c->title_en }}" maxlength="200"></label><button class="btn small">সেভ করুন</button></form>
                    @unless ($loop->first)<form method="post" action="{{ route('staff.lms.up', ['chapter', $c->id]) }}">@csrf<button class="link">পুরো অধ্যায় ওপরে নিন</button></form>@endunless
                </details>
                <ul class="records">
                    @foreach ($c->lessons as $l)
                        <li>
                            <x-icon :name="$l->icon()"/>
                            <div class="grow"><a href="{{ route('staff.lms.lesson', [$subject, $l]) }}">{{ $l->t('title') }}</a><small>{{ $l->about() }}@if ($l->opens_on?->isFuture()), খুলবে {{ Local::date($l->opens_on) }}@endif</small>@unless ($l->is_published)<em>লুকানো</em>@endunless</div>
                            @unless ($loop->first)<form method="post" action="{{ route('staff.lms.up', ['lesson', $l->id]) }}">@csrf<button class="btn line small" aria-label="{{ $l->t('title') }}: ওপরে নিন">↑</button></form>@endunless
                        </li>
                    @endforeach
                </ul>
            @endforeach
        </section>
        <section class="box lms"><h2>বিষয়ের তথ্য</h2>
            <form method="post" action="{{ route('staff.lms.subject', $subject) }}">@csrf @method('PUT')
                @include('staff.lms.subject-form')
                <label class="check"><input type="checkbox" name="is_published" value="1" @checked($subject->is_published)> ছাত্ররা দেখবে</label>
                <p class="row"><button class="btn">সেভ করুন</button></p>
            </form>
            <form method="post" action="{{ route('staff.lms.subject', $subject) }}" data-ask="{{ $subject->t('name') }}: বিষয়টা মুছবেন?">@csrf @method('DELETE')<button class="link">বিষয়টা মুছুন</button></form>
        </section>
    </div>
@endsection

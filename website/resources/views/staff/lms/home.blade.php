@extends('staff.layout')
@section('title', 'LMS')
@php use App\Support\{Learn, Local}; $state = Learn::state(); @endphp
@section('content')
    <div class="title"><h1>LMS</h1><a class="btn line" href="{{ route('staff.lms.settings') }}">সেটিং</a></div>
    @if ($state !== 'on')
        <p class="note">{{ $state === 'off' ? 'LMS এখন বন্ধ: ছাত্র বা শিক্ষক কেউ ঢুকতে পারছেন না।' : 'LMS এখন পরীক্ষায়: শুধু শিক্ষক আর সেটিংয়ে লেখা রোলগুলো ঢুকতে পারছেন।' }} সব সাজানো হলে <a href="{{ route('staff.lms.settings') }}">সেটিং</a> থেকে চালু করুন।</p>
    @endif
    <ul class="figs box">
        @foreach ($figures as [$label, $n, $to])<li><a href="{{ $to }}"><b>{{ Local::digits($n) }}</b>{{ $label }}</a></li>@endforeach
    </ul>
    @if ($owing->isNotEmpty())
        <section class="box lms"><h2>কার কী বাকি</h2><div class="over"><table class="tbl"><thead><tr><th>শিক্ষক</th><th class="n">খাতা দেখা</th><th class="n">সবচেয়ে পুরোনোটা</th><th class="n">প্রশ্নের উত্তর</th></tr></thead><tbody>
            @foreach ($owing as [$t, $papers, $questions, $old])<tr><td><b>{{ $t->name }}</b></td><td class="n" data-l="খাতা দেখা">{{ Local::digits($papers) }}</td><td class="n" data-l="সবচেয়ে পুরোনোটা">@if (! $papers) নেই @elseif ($old > 7)<span class="tag r">{{ Local::digits($old) }} দিন</span>@else{{ Local::digits($old) }} দিন @endif</td><td class="n" data-l="প্রশ্নের উত্তর">{{ Local::digits($questions) }}</td></tr>@endforeach
        </tbody></table></div></section>
    @endif
    <section class="box lms">
        <h2>যাঁদের খোঁজ নেওয়া দরকার</h2>
        <p>{{ Local::digits($days) }} দিনের বেশি LMS-এ ঢোকেননি।</p>
        <ul class="records">
            @forelse ($away as $s)
                <li><div class="grow"><b>{{ $s->name }}</b><small>রোল {{ Local::digits($s->code) }}, শেষ ঢুকেছেন {{ Local::digits((int) $s->seen_at->diffInDays(now())) }} দিন আগে</small></div></li>
            @empty
                <li><div class="grow">এখন কেউ নেই।</div></li>
            @endforelse
        </ul>
    </section>
@endsection

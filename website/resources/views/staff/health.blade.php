@extends('staff.layout')
@section('title', 'সাইটের স্বাস্থ্য')
@php use App\Support\Local; use Carbon\Carbon; $time = fn ($t) => Local::date($t).', '.Local::digits($t->format('g:i')).' '.$t->format('A'); $broken = $links['broken'] ?? []; @endphp
@section('content')
    <h1>সাইটের স্বাস্থ্য</h1>
    <ul class="health">
        <li class="box"><span @class(['mark', 'green' => ! $broken, 'late' => $broken])><x-icon :name="$broken ? 'link' : 'done'"/></span><div><b>{{ ! $links ? 'লিংক এখনো দেখা হয়নি' : ($broken ? Local::digits(count($broken)).'টা লিংক বা ফাইল খুলছে না' : 'সব লিংক ঠিক আছে') }}</b><small>{{ $links ? Local::digits($links['count']).'টার মধ্যে। শেষ দেখা '.$time(Carbon::parse($links['at'])->timezone(config('app.timezone'))) : 'রোজ একবার নিজে থেকে দেখা হয়' }}</small></div></li>
        <li class="box"><span class="mark"><x-icon name="folder"/></span><div><b>ছবি ও PDF {{ Local::size($files->sum('size')) }}</b><small>{{ Local::digits($files->count()) }}টা ফাইল। @if ($unused)<a href="{{ route('staff.files', ['show' => 'unused']) }}">অব্যবহৃত {{ Local::size($unused) }}, দেখে মুছুন</a>@else অব্যবহৃত কিছু নেই।@endif</small></div></li>
        <li class="box"><span class="mark"><x-icon name="text"/></span><div><b>ডাটাবেস {{ $database ? Local::size($database) : 'মাপা যায়নি' }}</b><small>সার্ভারের লগ {{ Local::size($logs) }}। হোস্টিংয়ের মোট জায়গা cPanel-এর Statistics-এ দেখা যায়।</small></div></li>
        <li class="box"><span @class(['mark', 'green' => $updated])><x-icon name="clock"/></span><div><b>{{ $updated ? 'শেষ আপডেট '.$time($updated) : 'আপডেটের সময় জানা যায়নি' }}</b><small>{{ config('site.release') ? 'সংস্করণ '.substr(config('site.release'), 0, 7) : 'সংস্করণ জানা যায়নি' }}</small></div></li>
        @php $late = $daily?->lt(now()->subHours(36)); @endphp
        <li class="box"><span @class(['mark', 'green' => $daily && ! $late, 'late' => $late])><x-icon name="calendar"/></span><div><b>{{ $daily ? 'রোজকার কাজ '.($late ? 'বন্ধ আছে' : 'চলছে') : 'রোজকার কাজের সময় জানা যায়নি' }}</b><small>{{ $daily ? 'শেষ চলেছে '.$time($daily).'।' : '' }} {{ $late ? 'cPanel → Cron Jobs-এ update.sh আছে কি না দেখুন।' : 'রিভিউ দেখা, পুরোনো ট্র্যাশ মোছা, লিংক দেখা।' }}</small></div></li>
    </ul>
    @if ($broken)
        <h2 class="gap">যেগুলো খুলছে না</h2>
        <ul class="records box broken">
            @foreach ($broken as [$link, $why, $where, $url])
                <li><div class="grow"><b>{{ $why }}</b><small>{{ $where }}</small><a href="{{ $link }}" target="_blank" rel="noopener noreferrer">{{ Str::limit($link, 110) }}</a></div><a class="btn line small" href="{{ $url }}">ঠিক করুন</a></li>
            @endforeach
        </ul>
    @endif
    <form method="post" action="{{ route('staff.health') }}" class="again">@csrf<button class="btn line">লিংক এখনই আবার দেখুন</button><p class="hint">আধা মিনিট পর্যন্ত লাগতে পারে।</p></form>
@endsection

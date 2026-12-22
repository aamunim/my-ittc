@extends('staff.layout')
@section('title', 'LMS: প্রশিক্ষণার্থী')
@php use App\Support\Local; @endphp
@section('content')
    <div class="title">
        <h1>প্রশিক্ষণার্থী</h1>
        <form method="post" action="{{ route('staff.lms.students.fetch') }}">@csrf<button class="btn blue">MY ITTC থেকে আনুন</button></form>
    </div>
    <p class="hint">নাম, ব্যাচ আর ফি-র অবস্থা MY ITTC থেকে আসে, এখানে বদলানো যায় না। {{ $fetched ? 'শেষ আনা হয়েছে '.Local::date(\Carbon\Carbon::parse($fetched)).', '.Local::digits(\Carbon\Carbon::parse($fetched)->format('g:i A')).'।' : 'এখনো আনা হয়নি: ওপরের বোতামে চাপুন।' }} কেউ LMS-এ ঢুকলে তাঁর তথ্য নিজে থেকেই হালনাগাদ হয়।</p>
    @if ($count)
        <form class="find lmsfind" role="search">
            <select name="batch" aria-label="ব্যাচ" data-go>
                <option value="">সব ব্যাচ ({{ Local::digits($count) }} জন)</option>
                @foreach ($batches as $b)<option value="{{ $b->id }}" @selected($batch === $b->id)>{{ $b->label() }}</option>@endforeach
            </select>
            <input type="search" name="q" value="{{ $words }}" placeholder="নাম বা রোল দিয়ে খুঁজুন" aria-label="খুঁজুন">
            <button class="btn line">খুঁজুন</button>
        </form>
        <div class="box over">
            <table class="tbl">
                <thead><tr><th>নাম</th><th>শেষ ঢুকেছেন</th><th class="n">বাকি ফি</th><th>LMS</th><th></th></tr></thead>
                <tbody>
                    @forelse ($students as $s)
                        <tr>
                            <td><b>{{ $s->name }}</b><small>রোল {{ Local::digits($s->code) }}@if ($s->batch), {{ $s->batch->label() }}@endif</small></td>
                            <td data-l="শেষ ঢুকেছেন">{{ $s->seen_at ? ($s->seen_at->isToday() ? 'আজ' : Local::digits((int) ceil($s->seen_at->diffInDays(now()))).' দিন আগে') : 'এখনো না' }}</td>
                            <td class="n" data-l="বাকি ফি">@if ($s->overdue){{ Local::money($s->overdue) }}<small>{{ Local::digits($s->lateDays()) }} দিন পার</small>@else নেই @endif</td>
                            <td data-l="LMS">
                                @if ($s->is_exempt)<em class="tag b">ছাড় দেওয়া</em>
                                @else {!! ['limit' => '<em class="tag y">কিছু অংশ বন্ধ</em>', 'lock' => '<em class="tag r">বন্ধ</em>', 'remind' => '<em class="tag y">মনে করাচ্ছে</em>'][$s->feeAct()] ?? '<em class="tag g">খোলা</em>' !!}
                                @endif
                            </td>
                            <td class="n">
                                @if ($s->overdue || $s->is_exempt)
                                    <form method="post" action="{{ route('staff.lms.students.exempt', $s) }}">@csrf @method('PUT')<input type="hidden" name="exempt" value="{{ $s->is_exempt ? 0 : 1 }}"><button class="link">{{ $s->is_exempt ? 'ছাড় তুলে নিন' : 'ছাড় দিন' }}</button></form>
                                @endif
                            </td>
                        </tr>
                    @empty
                        <tr><td colspan="5">এমন কাউকে পাওয়া যায়নি।</td></tr>
                    @endforelse
                </tbody>
            </table>
        </div>
        {{ $students->links('parts.pages') }}
    @endif
@endsection

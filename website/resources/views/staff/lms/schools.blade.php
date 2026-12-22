@extends('staff.layout')
@section('title', 'LMS: Practice Teaching')
@php use App\Support\Local; @endphp
@section('content')
    <div class="title"><h1>Practice Teaching</h1><a class="btn blue" href="{{ route('staff.lms.school') }}"><x-icon name="plus"/>স্কুল যোগ করুন</a></div>
    @if ($schools->isEmpty())<p>এখনো কোনো স্কুল নেই। স্কুল যোগ করে পর্যবেক্ষক শিক্ষক আর প্রশিক্ষণার্থী বেছে দিন।</p>@else
        <div class="box over"><table class="tbl"><thead><tr><th>স্কুল</th><th>পর্যবেক্ষক</th><th class="n">প্রশিক্ষণার্থী</th><th class="n">পর্যবেক্ষণ হয়েছে</th><th></th></tr></thead>
            <tbody>@foreach ($schools as $s)<tr><td><b>{{ $s->t('name') }}</b><small>{{ $s->address }}</small></td><td data-l="পর্যবেক্ষক">{{ $s->teacher?->t('name') ?? 'নেই' }}</td><td class="n" data-l="প্রশিক্ষণার্থী">{{ Local::digits($s->students_count) }}</td><td class="n" data-l="পর্যবেক্ষণ হয়েছে">{{ Local::digits($observed[$s->id] ?? 0) }}</td><td class="n"><div class="acts"><a class="btn line small" href="{{ route('staff.lms.school', $s) }}">খুলুন</a></div></td></tr>@endforeach</tbody></table></div>
        @if ($without)<p>{{ Local::digits($without) }} জনের স্কুল এখনো ঠিক হয়নি।</p>@endif
    @endif
    <section class="box lms"><h2>প্রত্যেকে কয়টা ক্লাস নেবেন</h2><form class="lmsfind" method="post" action="{{ route('staff.lms.schools.goal') }}">@csrf @method('PUT')<input type="number" name="classes" min="1" max="200" value="{{ App\Models\Learn\Taught::goal() }}" aria-label="কয়টা ক্লাস" required><button class="btn">সেভ করুন</button></form></section>
@endsection

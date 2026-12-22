@extends('staff.layout')
@section('title', 'LMS: অ্যাসাইনমেন্ট')
@php use App\Support\Local; @endphp
@section('content')
    <div class="title"><h1>অ্যাসাইনমেন্ট</h1>@if ($subjects->isNotEmpty())<a class="btn blue" href="{{ route('staff.lms.task') }}"><x-icon name="plus"/>নতুন অ্যাসাইনমেন্ট</a>@endif</div>
    <p>শিক্ষকেরা নিজের বিষয়ে নিজেই অ্যাসাইনমেন্ট দিতে পারেন।</p>
    <form class="find lmsfind"><select name="subject" aria-label="বিষয়" data-go><option value="">সব বিষয়</option>@foreach ($subjects as $s)<option value="{{ $s->id }}" @selected((int) request('subject') === $s->id)>{{ $s->t('name') }}</option>@endforeach</select></form>
    @if ($tasks->isEmpty())<p>এখনো কোনো অ্যাসাইনমেন্ট নেই।</p>@else
        <div class="box over"><table class="tbl">
            <thead><tr><th>নাম</th><th>শিক্ষক</th><th>শেষ দিন</th><th class="n">জমা</th><th class="n">দেখা বাকি</th><th></th></tr></thead>
            <tbody>@foreach ($tasks as $t)<tr>
                <td><b>{{ $t->t('title') }}</b><small>{{ collect([$t->subject->t('name'), $t->batch?->label()])->filter()->join(', ') }}</small>@if (! $t->is_published)<span class="tag">লুকানো</span>@endif</td>
                <td data-l="শিক্ষক">{{ $t->subject->taughtBy() ?: 'নেই' }}</td><td data-l="শেষ দিন">{{ Local::date($t->due_on) }}</td>
                <td class="n" data-l="জমা">{{ Local::digits($t->papers_count) }}</td><td class="n" data-l="দেখা বাকি">{{ Local::digits($t->new_count) }}</td>
                <td class="n"><div class="acts"><a class="btn line small" href="{{ route('staff.lms.task', $t) }}">খুলুন</a></div></td>
            </tr>@endforeach</tbody>
        </table></div>{{ $tasks->links('parts.pages') }}
    @endif
@endsection

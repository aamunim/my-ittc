@extends('staff.layout')
@section('title', 'LMS: উপস্থিতি')
@php use App\Models\Learn\{ClassTime, RollCall}; use App\Support\Local; @endphp
@section('content')
    <div class="title"><h1>উপস্থিতি</h1>@if ($students->isNotEmpty())<a class="btn line" href="{{ route('staff.lms.attendance', array_filter($of) + ['excel' => 1]) }}"><x-icon name="down"/>Excel নামান</a>@endif</div>
    <p>শিক্ষক LMS-এর রুটিন থেকে হাজিরা নেন। দেরিতে আসাও উপস্থিতি ধরা হয়।</p>
    <form class="find lmsfind"><select name="batch" aria-label="ব্যাচ"><option value="">সব ব্যাচ</option>@foreach ($batches as $b)<option value="{{ $b->id }}" @selected((int) $of['batch'] === $b->id)>{{ $b->label() }}</option>@endforeach</select><select name="subject" aria-label="বিষয়"><option value="">সব বিষয়</option>@foreach ($subjects as $s)<option value="{{ $s->id }}" @selected((int) $of['subject'] === $s->id)>{{ $s->t('name') }}</option>@endforeach</select><input class="day" type="date" name="from" value="{{ $of['from'] }}" aria-label="কবে থেকে"><input class="day" type="date" name="to" value="{{ $of['to'] }}" aria-label="কবে পর্যন্ত"><button class="btn line">দেখান</button></form>
    @if ($students->isEmpty())<p>এখনো কোনো হাজিরা নেই।</p>@else
        <div class="box over"><table class="tbl"><thead><tr><th>নাম</th><th class="n">উপস্থিত</th><th class="n">দেরিতে</th><th class="n">অনুপস্থিত</th><th class="n">হার</th></tr></thead><tbody>
            @foreach ($students as $s) @php $x = $sums[$s->id]; @endphp<tr><td><b>{{ $s->name }}</b><small>{{ collect([Local::digits($s->code), $s->batch?->label()])->filter()->join(', ') }}</small></td><td class="n" data-l="উপস্থিত">{{ Local::digits($x->here) }}</td><td class="n" data-l="দেরিতে">{{ Local::digits($x->late) }}</td><td class="n" data-l="অনুপস্থিত">{{ Local::digits($x->absent) }}</td><td class="n" data-l="হার"><span class="tag {{ $x->percent < RollCall::LOW ? 'r' : 'g' }}">{{ Local::digits($x->percent) }}%</span></td></tr>@endforeach
        </tbody></table></div>{{ $students->links('parts.pages') }}
    @endif
    @if ($last->isNotEmpty())<section class="box lms gap"><h2>শেষ কয়েকটা হাজিরা</h2><ul class="records">@foreach ($last as $c)<li><div class="grow"><b>{{ $c->subject->t('name') }}</b><small>{{ Local::date($c->day) }}, {{ ClassTime::time($c->starts_at) }}, {{ $c->who }}</small></div><span class="tag">{{ Local::digits($c->students_count - $c->absent_count) }} / {{ Local::digits($c->students_count) }} জন</span></li>@endforeach</ul></section>@endif
@endsection

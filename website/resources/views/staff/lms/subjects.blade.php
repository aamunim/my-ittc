@extends('staff.layout')
@section('title', 'LMS: বিষয় ও পাঠ')
@php use App\Support\Local; @endphp
@section('content')
    <h1>বিষয় ও পাঠ</h1>
    @if ($subjects->isNotEmpty())
        <div class="box over"><table class="tbl">
            <thead><tr><th>বিষয়</th><th>শিক্ষক</th><th class="n">পাঠ</th><th class="n">ম্যাটেরিয়াল</th><th></th></tr></thead>
            <tbody>
                @foreach ($subjects as $s)
                    <tr>
                        <td><b>{{ $s->t('name') }}</b><small>{{ $s->batches->isEmpty() ? 'সব ব্যাচ' : $s->batches->map->label()->join('; ') }}@unless ($s->is_published), লুকানো@endunless</small></td>
                        <td data-l="শিক্ষক">{{ $s->taughtBy() ?: 'নেই' }}</td>
                        <td class="n" data-l="পাঠ">{{ Local::digits($s->lessons_count) }}</td>
                        <td class="n" data-l="ম্যাটেরিয়াল">{{ Local::digits($s->materials_count) }}</td>
                        <td class="n"><div class="acts">@unless ($loop->first)<form method="post" action="{{ route('staff.lms.up', ['subject', $s->id]) }}">@csrf<button class="btn line small" aria-label="{{ $s->t('name') }}: ওপরে নিন">↑</button></form>@endunless<a class="btn line small" href="{{ route('staff.lms.subject', $s) }}">সাজান</a></div></td>
                    </tr>
                @endforeach
            </tbody>
        </table></div>
    @endif
    <section class="box lms gap"><h2>নতুন বিষয়</h2>
        <form method="post" action="{{ route('staff.lms.subjects') }}">@csrf @include('staff.lms.subject-form')<button class="btn blue">যোগ করুন</button></form>
    </section>
@endsection

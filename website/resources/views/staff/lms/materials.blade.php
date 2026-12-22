@extends('staff.layout')
@section('title', 'LMS: কোর্স ম্যাটেরিয়াল')
@php use App\Support\Local; use App\Models\Learn\Material; @endphp
@section('content')
    <div class="title"><h1>কোর্স ম্যাটেরিয়াল</h1>@if ($subjects->isNotEmpty())<a class="btn blue" href="{{ route('staff.lms.material', array_filter(['subject' => $of])) }}"><x-icon name="plus"/>নতুন ম্যাটেরিয়াল</a>@endif</div>
    @if ($subjects->isEmpty())<p>আগে <a href="{{ route('staff.lms.subjects') }}">একটা বিষয়</a> যোগ করুন।</p>@else
        <form class="find lmsfind" role="search">
            <select name="subject" aria-label="বিষয়" data-go><option value="">সব বিষয়</option>@foreach ($subjects as $s)<option value="{{ $s->id }}" @selected($of === $s->id)>{{ $s->t('name') }}</option>@endforeach</select>
            <input type="search" name="q" value="{{ $words }}" placeholder="নাম দিয়ে খুঁজুন" aria-label="খুঁজুন"><button class="btn line">খুঁজুন</button>
        </form>
        <div class="box over"><table class="tbl">
            <thead><tr><th>নাম</th><th>ধরন</th><th class="n">কতজন খুলেছেন</th><th>নামানো যাবে</th><th>দেখাবে</th></tr></thead>
            <tbody>
                @forelse ($materials as $m)
                    @php $kd = Material::KINDS[$m->kind]; @endphp
                    <tr>
                        <td><b><a href="{{ route('staff.lms.material', $m) }}">{{ $m->t('title') }}</a></b><small>{{ $m->subject->t('name') }}, {{ $m->lesson?->t('title') ?? 'পুরো বিষয়' }}</small>@if ($m->source && ! $m->file)<em class="tag y">PDF কপি নেই: পাতায় পড়া যাবে না</em>@endif</td>
                        <td data-l="ধরন">{{ __($kd[2]) }}</td>
                        <td class="n" data-l="কতজন খুলেছেন">{{ Local::digits($m->opened) }}</td>
                        @foreach (['is_downloadable' => 'নামানো যাবে', 'is_published' => 'দেখাবে'] as $flag => $label)
                            <td data-l="{{ $label }}">@if ($flag === 'is_downloadable' && in_array($m->kind, ['note', 'link']))<span class="muted">দরকার নেই</span>@else<form method="post" action="{{ route('staff.lms.flip', ['material', $m->id]) }}">@csrf<input type="hidden" name="flag" value="{{ $flag }}"><button class="flip" role="switch" aria-checked="{{ $m->$flag ? 'true' : 'false' }}" aria-label="{{ $m->t('title') }}: {{ $label }}"></button></form>@endif</td>
                        @endforeach
                    </tr>
                @empty
                    <tr><td colspan="5">কিছু পাওয়া যায়নি।</td></tr>
                @endforelse
            </tbody>
        </table></div>
        {{ $materials->links('parts.pages') }}
    @endif
@endsection

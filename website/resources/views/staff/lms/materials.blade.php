@extends('staff.layout')
@section('title', __('LMS: course materials'))
@php use App\Support\Local; use App\Models\Learn\Material; @endphp
@section('content')
    <div class="title"><h1>{{ __('Course materials') }}</h1>@if ($subjects->isNotEmpty())<a class="btn blue" href="{{ route('staff.lms.material', array_filter(['subject' => $of])) }}"><x-icon name="plus"/>{{ __('New material') }}</a>@endif</div>
    @if ($subjects->isEmpty())<p>{{ __('First add a subject:') }} <a href="{{ route('staff.lms.subjects') }}">{{ __('Subjects and lessons') }}</a></p>@else
        <form class="find lmsfind" role="search">
            <select name="subject" aria-label="{{ __('Subject') }}" data-go><option value="">{{ __('All subjects') }}</option>@foreach ($subjects as $s)<option value="{{ $s->id }}" @selected($of === $s->id)>{{ $s->t('name') }}</option>@endforeach</select>
            <input type="search" name="q" value="{{ $words }}" placeholder="{{ __('Search by name') }}" aria-label="{{ __('Search') }}"><button class="btn line">{{ __('Search') }}</button>
        </form>
        <div class="box over"><table class="tbl">
            <thead><tr><th>{{ __('Name') }}</th><th>{{ __('Kind') }}</th><th class="n">{{ __('Opened by') }}</th><th>{{ __('Can be downloaded') }}</th><th>{{ __('Shows') }}</th></tr></thead>
            <tbody>
                @forelse ($materials as $m)
                    @php $kd = Material::KINDS[$m->kind]; @endphp
                    <tr>
                        <td><b><a href="{{ route('staff.lms.material', $m) }}">{{ $m->t('title') }}</a></b><small>{{ $m->subject->t('name') }}, {{ $m->lesson?->t('title') ?? __('Whole subject') }}</small>@if ($m->source && ! $m->file)<em class="tag y">{{ __('No PDF copy: it cannot be read on the page') }}</em>@endif</td>
                        <td data-l="{{ __('Kind') }}">{{ __($kd[2]) }}</td>
                        <td class="n" data-l="{{ __('Opened by') }}">{{ Local::digits($m->opened) }}</td>
                        @foreach (['is_downloadable' => __('Can be downloaded'), 'is_published' => __('Shows')] as $flag => $label)
                            <td data-l="{{ $label }}">@if ($flag === 'is_downloadable' && in_array($m->kind, ['note', 'link']))<span class="muted">{{ __('Not needed') }}</span>@else<form method="post" action="{{ route('staff.lms.flip', ['material', $m->id]) }}">@csrf<input type="hidden" name="flag" value="{{ $flag }}"><button class="flip" role="switch" aria-checked="{{ $m->$flag ? 'true' : 'false' }}" aria-label="{{ $m->t('title') }}: {{ $label }}"></button></form>@endif</td>
                        @endforeach
                    </tr>
                @empty
                    <tr><td colspan="5">{{ __('Nothing found.') }}</td></tr>
                @endforelse
            </tbody>
        </table></div>
        {{ $materials->links('parts.pages') }}
    @endif
@endsection

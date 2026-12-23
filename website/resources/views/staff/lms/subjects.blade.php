@extends('staff.layout')
@section('title', __('LMS: subjects and lessons'))
@php use App\Support\Local; @endphp
@section('content')
    <h1>{{ __('Subjects and lessons') }}</h1>
    @if ($subjects->isNotEmpty())
        <div class="box over"><table class="tbl">
            <thead><tr><th>{{ __('Subject') }}</th><th>{{ __('Teachers') }}</th><th class="n">{{ __('Lessons') }}</th><th class="n">{{ __('Materials') }}</th><th></th></tr></thead>
            <tbody>
                @foreach ($subjects as $s)
                    <tr>
                        <td class="faced">@include('staff.lms.face', ['colourOf' => $s])<b>{{ $s->t('name') }}</b><small>{{ $s->batches->isEmpty() ? __('All batches') : $s->batches->map->label()->join('; ') }}@unless ($s->is_published){{ __(', hidden') }}@endunless</small></td>
                        <td data-l="{{ __('Teachers') }}">{{ $s->taughtBy() ?: __('None') }}</td>
                        <td class="n" data-l="{{ __('Lessons') }}">{{ Local::digits($s->lessons_count) }}</td>
                        <td class="n" data-l="{{ __('Materials') }}">{{ Local::digits($s->materials_count) }}</td>
                        <td class="n"><div class="acts">@unless ($loop->first)<form method="post" action="{{ route('staff.lms.up', ['subject', $s->id]) }}">@csrf<button class="btn line small" aria-label="{{ __('Move up: :name', ['name' => $s->t('name')]) }}">↑</button></form>@endunless<a class="btn line small" href="{{ route('staff.lms.subject', $s) }}">{{ __('Arrange') }}</a></div></td>
                    </tr>
                @endforeach
            </tbody>
        </table></div>
    @endif
    <section class="box lms gap"><h2>{{ __('New subject') }}</h2>
        <form method="post" action="{{ route('staff.lms.subjects') }}">@csrf @include('staff.lms.subject-form')<button class="btn blue">{{ __('Add') }}</button></form>
    </section>
@endsection

{{-- Batches and schools, each to print all its portfolios. --}}
@php use App\Support\Local; @endphp
<header><div><h2>{{ __('Many portfolios at once') }}</h2><small>{{ __('One after another in a single page, to print or keep as one PDF.') }}</small></div></header>
<div class="in">@if (collect($groups)->every->isEmpty())<p>{{ __('Nobody has written down a class yet.') }}</p>@endif
    @foreach ($groups as $name => $some)@if ($some->isNotEmpty())<h3>{{ $name }}</h3><ul class="plain folios">@foreach ($some as $g)<li><a href="{{ $g->url }}" target="_blank"><x-icon name="page"/><b>{{ $g->name }}</b><small>{{ trans_choice(':n trainee|:n trainees', $g->count, ['n' => Local::digits($g->count)]) }}</small></a></li>@endforeach</ul>@endif @endforeach
</div>

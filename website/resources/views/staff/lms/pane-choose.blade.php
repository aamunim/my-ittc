{{-- The subject of a new quiz or of new questions. --}}
@php use App\Support\Local; @endphp
<header><div><h2>{{ $title }}</h2><small>{{ __('Which subject is it for?') }}</small></div></header>
<div class="in"><ul class="rows">@forelse ($subjects as $s)<li><a class="pers grow" @if ($bank) href="{{ route('staff.lms.bank.question', $s) }}" data-pane @else href="{{ route('staff.lms.quiz', ['subject' => $s->id]) }}" @endif>@include('staff.lms.face', ['colourOf' => $s])<span><b>{{ $s->t('name') }}</b><small>{{ __(':n in the bank', ['n' => trans_choice(':n question|:n questions', $s->bank_count, ['n' => Local::digits($s->bank_count)])]) }}</small></span></a></li>@empty<li><a href="{{ route('staff.lms.subjects') }}">{{ __('First add a subject') }}</a></li>@endforelse</ul></div>

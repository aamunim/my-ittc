{{-- Marks that were changed ($all), the last first. --}}
@php use App\Support\Local; $n = Local::digits(...); @endphp
<ul class="rows">@foreach ($all as $c)<li>@include('staff.lms.face', ['name' => $c->student->name, 'id' => $c->student_id])<span><b>{{ $c->student->name }}</b><small>{{ collect([$c->what, $c->who, Local::date($c->created_at), $c->why ? __('Why: :why', ['why' => $c->why]) : null])->filter()->join(', ') }}</small></span><span class="shift"><s>{{ $n($c->was) }}</s> → <b>{{ $c->now === null ? __('Empty') : $n($c->now) }}</b></span></li>@endforeach</ul>

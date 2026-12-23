{{-- What each teacher did in a month. --}}
@extends('staff.layout')
@section('title', __("Teachers' work"))
@section('content')
    <p class="crumb"><a href="{{ route('staff.lms.teachers') }}">{{ __('Teachers') }}</a></p>
    <div class="title"><div><h1>{{ __("Teachers' work") }}</h1><p>{{ __('What each teacher did in the LMS in one month') }}</p></div>@if ($paper)<a class="btn line" href="{{ route('staff.lms.teachers.report.excel', ['month' => $month->format('Y-m')]) }}"><x-icon name="down"/>{{ __('Get Excel') }}</a><button type="button" class="btn" data-print><x-icon name="down"/>{{ __('Print or keep as PDF') }}</button>@endif</div>
    <div class="press">
        <div class="wishes"><form>
            <label class="fld"><span>{{ __('Month') }}</span><select name="month" data-go>@foreach ($months->contains(fn ($m) => $m->equalTo($month)) ? $months : $months->push($month) as $m)<option value="{{ $m->format('Y-m') }}" @selected($m->equalTo($month))>{{ App\Support\Register::month($m) }}</option>@endforeach</select></label>
            @include('staff.lms.paper-lang')
        </form></div>
        <div>@if ($paper)@include('staff.lms.paper-shown')@else<p class="box">{{ __('No teachers yet. Add the first one.') }}</p>@endif</div>
    </div>
@endsection

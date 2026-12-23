{{-- The weekly routine on paper. --}}
@extends('staff.layout')
@section('title', __('Class routine'))
@section('content')
    <p class="crumb"><a href="{{ route('staff.lms.routine', array_filter(['of' => $of])) }}">{{ __('Routine') }}</a></p>
    <div class="title"><div><h1>{{ __('Print the routine') }}</h1><p>{{ __('The weekly classes, without those of one day only') }}</p></div>@if ($paper)<button type="button" class="btn" data-print><x-icon name="down"/>{{ __('Print or keep as PDF') }}</button>@endif</div>
    <div class="press">
        <div class="wishes"><form>
            <label class="fld"><span>{{ __('Whose routine') }}</span><select name="of" data-go>@include('staff.lms.routine-whose')</select></label>
            @include('staff.lms.paper-lang')
        </form></div>
        <div>@if ($paper)@include('staff.lms.paper-shown')@else<p class="box">{{ __('There is no weekly class here.') }}</p>@endif</div>
    </div>
@endsection
